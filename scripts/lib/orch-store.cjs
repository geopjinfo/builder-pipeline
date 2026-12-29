'use strict';
/**
 * Batch orchestrator store — where a run's state lives and how it is written safely (feature `orchestrator`).
 *
 * Root: `<primary checkout>/.pipeline/orchestrator/` (gitignored with the rest of `.pipeline/`), found through the
 * git common dir, so every worktree of the repo resolves the SAME root. `BUILDER_ORCH_DIR` overrides it (tests,
 * scratch runs).
 *
 *   claims.json                 file claims of every live lane, across all runs (orch-claims.cjs)
 *   PAUSE                       present = every run is paused (one command halts all lanes)
 *   merge.lock                  one merge at a time, machine-wide (orch-merge.cjs)
 *   ratelimit.json              the one global 429 record (orch-ratelimit.cjs)
 *   tests.json · workers.json   the runtime switches (orch-preflight.cjs, orch-credit.cjs)
 *   runs/<run>/state.json       the run: lanes, seat, branch, level, status, timings
 *   runs/<run>/events.jsonl     append-only log of every transition
 *   runs/<run>/{lanes.json,briefs/,results/,headsups/,logs/,lease.json}
 *
 * WHY atomic writes under a lock with a liveness rule: the orchestrating session can be killed at any point (a
 * crash, a compaction, a closed window). A half-written state file would lose every lane's status; a lock left
 * behind by a dead process would block the next session forever. So every write is tmp + rename under an O_EXCL
 * lock whose body names the holder's pid. A lock whose holder is dead is taken over at once; a lock whose holder
 * is alive is never taken over, however old (a merge holds its lock through the gates); a lock with no pid in its
 * body (torn, or written by 2.3.0 and earlier) is taken over after `staleMs` (REQ-2090, AM-37).
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

/** The primary checkout of the repo `cwd` is in (the parent of the git common dir). */
function primaryRoot(cwd = process.cwd()) {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd, encoding: 'utf8' }).trim();
  return path.dirname(common);
}

function orchRoot(env = process.env, cwd = process.cwd()) {
  if (env.BUILDER_ORCH_DIR) return path.resolve(env.BUILDER_ORCH_DIR);
  return path.join(primaryRoot(cwd), '.pipeline', 'orchestrator');
}

const RUN_ID = /^[a-z0-9][a-z0-9-]{1,40}$/;

function runDir(root, runId) {
  if (!RUN_ID.test(String(runId))) throw new Error(`bad run id ${JSON.stringify(runId)} (lowercase, digits, '-'; 2-41 chars)`);
  return path.join(root, 'runs', runId);
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT' && fallback !== undefined) return fallback;
    throw e;
  }
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

const DEFAULT_STALE_MS = Number(process.env.BUILDER_ORCH_STALE_MS) || 60000;

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** True when `pid` runs now. EPERM means it exists under another user, which is alive for this rule. */
function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/**
 * What a lock file says about its holder: `{ pid, at }` from the body `<pid> <iso>` this module writes, or from the
 * JSON `{ pid, at }` the credit runner writes; `pid` null when the body holds neither (torn, or a 2.3.0 lock).
 */
function parseLockBody(text) {
  const t = String(text || '').trim();
  if (!t) return { pid: null, at: null };
  if (t[0] === '{') {
    try {
      const j = JSON.parse(t);
      return { pid: Number.isInteger(j.pid) ? j.pid : null, at: typeof j.at === 'string' ? j.at : null };
    } catch (_) {
      return { pid: null, at: null };
    }
  }
  const m = /^(\d+)(?:\s+(\S+))?/.exec(t);
  return m ? { pid: Number(m[1]), at: m[2] || null } : { pid: null, at: null };
}

/** One lock file as `orch locks` reports it: holder pid, whether it runs, age, and what the rule does with it. */
function inspectLock(lockFile, { alive = pidAlive, now = Date.now(), staleMs = DEFAULT_STALE_MS } = {}) {
  let body = '';
  let mtimeMs = now;
  try {
    body = fs.readFileSync(lockFile, 'utf8');
    mtimeMs = fs.statSync(lockFile).mtimeMs;
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  const { pid, at } = parseLockBody(body);
  const ageMs = Math.max(0, Math.round(now - mtimeMs));
  const holder = pid === null ? 'unknown' : alive(pid) ? 'alive' : 'dead';
  const takeover = holder === 'dead' || (holder === 'unknown' && ageMs > staleMs);
  return { file: lockFile, pid, at, holder, ageMs, takeover };
}

/**
 * Take a lock file away from a holder that is gone, under `<lock>.guard`. The guard is an O_EXCL file with this pid:
 * of two waiters that read the same dead holder, one creates it and the other looks again. Under the guard the lock is
 * read a second time and removed only if it still names the dead holder that was read before — a rename of the lock
 * path was not enough (CI, 29 December): the loser of the race renamed the winner's fresh lock away, because a rename
 * acts on the path, not on the file that was inspected. A guard whose own holder died is removed by the same pid rule.
 * Returns true when this caller removed the lock; false means look again.
 */
function takeOverLock(lockFile, held, { alive = pidAlive, staleMs = DEFAULT_STALE_MS } = {}) {
  const guard = `${lockFile}.guard`;
  let fd;
  try {
    fd = fs.openSync(guard, 'wx');
  } catch (e) {
    if (e.code !== 'EEXIST') return false;
    const g = inspectLock(guard, { alive, staleMs });
    if (g && g.takeover) {
      try {
        fs.unlinkSync(guard); // a taker-over that died mid-way
      } catch (_) {
        /* gone already */
      }
    }
    return false;
  }
  try {
    fs.writeSync(fd, `${process.pid} ${new Date().toISOString()}\n`);
    fs.closeSync(fd);
    const again = inspectLock(lockFile, { alive, staleMs });
    if (!again || !again.takeover || again.pid !== held.pid) return false; // released, or a new holder since the read
    fs.unlinkSync(lockFile);
    return true;
  } catch (_) {
    return false;
  } finally {
    try {
      fs.unlinkSync(guard);
    } catch (_) {
      /* gone already */
    }
  }
}

/**
 * Run `fn` holding `lockFile`. A lock whose holder pid is dead is taken over at once. A lock whose holder is alive is
 * never taken over: after `waitMs` the caller gets `LOCK_BUSY` naming the pid and the age. A lock with no pid in its
 * body is taken over after `staleMs`, as before (REQ-2090).
 */
function withLock(lockFile, fn, { waitMs = 15000, staleMs = DEFAULT_STALE_MS, alive = pidAlive } = {}) {
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  const t0 = Date.now();
  const until = t0 + waitMs;
  let waited = false;
  for (;;) {
    try {
      const fd = fs.openSync(lockFile, 'wx');
      fs.writeSync(fd, `${process.pid} ${new Date().toISOString()}\n`);
      fs.closeSync(fd);
      break;
    } catch (e) {
      // Windows answers an exclusive create, or a read, of a file another process holds open or is deleting with
      // EPERM or EBUSY, not EEXIST (CI, 29 December): that is a lock in flight, so look again until the wait ends.
      if (!['EEXIST', 'EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      let held;
      try {
        held = e.code === 'EEXIST' ? inspectLock(lockFile, { alive, staleMs }) : undefined;
      } catch (e2) {
        if (!['EPERM', 'EBUSY', 'EACCES'].includes(e2.code)) throw e2;
        held = undefined;
      }
      if (held === undefined) {
        if (Date.now() > until) {
          const err = new Error(`lock busy: ${lockFile} (${e.code}: the file is held open or being removed by another process)`);
          err.code = 'LOCK_BUSY';
          throw err;
        }
        sleep(50);
        continue;
      }
      if (!held) continue; // released between our open and our read
      if (held.takeover) {
        if (takeOverLock(lockFile, held, { alive, staleMs })) lockEvent('lock.takeover', lockFile, { fromPid: held.pid, pidAlive: held.holder === 'alive', ageMs: held.ageMs });
        continue;
      }
      if (!waited && Date.now() - t0 > 1000) {
        waited = true;
        lockEvent('lock.wait', lockFile, { heldBy: held.pid, pidAlive: held.holder === 'alive', ageMs: held.ageMs, waitedMs: Date.now() - t0 });
      }
      if (Date.now() > until) {
        const who = held.pid === null ? `no pid in the lock, ${Math.round(held.ageMs / 1000)} s old` : `pid ${held.pid} alive, held ${Math.round(held.ageMs / 1000)} s`;
        lockEvent('lock.busy', lockFile, { heldBy: held.pid, pidAlive: held.holder === 'alive', ageMs: held.ageMs, waitedMs: Date.now() - t0 });
        const err = new Error(`lock busy: ${lockFile} (${who})`);
        err.code = 'LOCK_BUSY';
        err.lock = held;
        throw err;
      }
      sleep(100);
    }
  }
  const acquiredAt = Date.now();
  lockEvent('lock.acquire', lockFile, { waitedMs: acquiredAt - t0 });
  try {
    return fn();
  } finally {
    try {
      fs.unlinkSync(lockFile);
    } catch (_) {
      /* already gone */
    }
    const heldMs = Date.now() - acquiredAt;
    if (heldMs > 1000) lockEvent('lock.release', lockFile, { heldMs });
  }
}

/**
 * One event on the channel (specs/event-channel.spec.md). The bus is loaded only when a command turned it on: with
 * `features.eventBus` off the module is never required and nothing is written. The channel never stops a write.
 */
let bus = null;
function emitEvent(kind, data, ctx) {
  if (!process.env.BUILDER_EVENT_BUS_ON) return false;
  try {
    bus = bus || require('./event-bus.cjs');
    return bus.emit(kind, data, ctx ? { ctx } : {});
  } catch (_) {
    return false;
  }
}
function lockEvent(kind, lockFile, data) {
  if (!process.env.BUILDER_EVENT_BUS_ON) return;
  try {
    bus = bus || require('./event-bus.cjs');
    if (!bus.wantsLockEvent(kind)) return;
    bus.emit(kind, { lock: path.basename(lockFile), ...data });
  } catch (_) {
    /* the channel never stops a write */
  }
}

/**
 * Every lock file under the orchestrator root: `*.lock` and `*.guard` at the root, under `runs/<run>/`, under
 * `credit-targets/`, plus the `.pipeline` credit queues' `runner.lock` when a run names its worktrees. Sorted by path.
 */
function listLocks(root, opts = {}) {
  const dirs = [root, path.join(root, 'credit-targets')];
  try {
    for (const d of fs.readdirSync(path.join(root, 'runs'), { withFileTypes: true })) if (d.isDirectory()) dirs.push(path.join(root, 'runs', d.name));
  } catch (_) {
    /* no runs yet */
  }
  const found = [];
  for (const d of dirs) {
    let names = [];
    try {
      names = fs.readdirSync(d);
    } catch (_) {
      continue;
    }
    for (const n of names) if (/\.(lock|guard)$/.test(n)) found.push(path.join(d, n));
  }
  return found
    .map((f) => inspectLock(f, opts))
    .filter(Boolean)
    .map((l) => ({ ...l, name: path.relative(root, l.file).split(path.sep).join('/') }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** The `locks:` lines of `orch status`: one per lock file, or one line saying none is held. */
function lockLines(root, opts = {}) {
  const locks = listLocks(root, opts);
  if (!locks.length) return ['locks: none held'];
  const secs = (ms) => `${Math.round(ms / 1000)} s`;
  return locks.map((l) => {
    const who = l.pid === null ? 'no pid in the lock' : `pid ${l.pid} ${l.holder}`;
    const rule = l.takeover ? 'next taker takes it over' : l.holder === 'alive' ? 'held; never taken over while the pid runs' : `taken over after ${secs(opts.staleMs || DEFAULT_STALE_MS)}`;
    return `locks: ${l.name} · ${who} · ${secs(l.ageMs)} old${l.at ? ` (since ${l.at})` : ''} · ${rule}`;
  });
}

module.exports = { primaryRoot, orchRoot, runDir, readJson, writeJsonAtomic, withLock, takeOverLock, emitEvent, pidAlive, parseLockBody, inspectLock, listLocks, lockLines, DEFAULT_STALE_MS, RUN_ID };
