'use strict';
/**
 * The event channel — one append-only envelope for every event the orchestrator store writes, and one reader
 * (specs/event-channel.spec.md REQ-2089, D235, D236; `features.eventBus`, EXPERIMENTS §32).
 *
 * Envelope, one line per event, LF only:
 *   { v: 1, ts, kind, by: { proc, pid }, run?, lane?, id, data }
 * Order inside a file is the byte offset; across files `ts` merges them and file order breaks a tie. No sequence
 * number and no signature: every writer runs as one user on one machine, so a signature would prove nothing (D241).
 *
 * Files. The run's own `runs/<run>/events.jsonl` (lane, merge and lease events, written since 1.0 as `{at, type}`;
 * the reader maps them) and the store-wide day file `<orch root>/events/<YYYY-MM-DD>.jsonl` for the lock and claim
 * events of every run. A day file is never trimmed: `run-sweep` moves old ones to the trash by rename (REQ-2094).
 *
 * WHY one `fs.writeSync` on a descriptor opened for append: a single write on a regular file is not interleaved by
 * ext4, xfs, tmpfs or NTFS, whatever its size; `appendFileSync` loops on a short write and can leave half a line
 * between another writer's lines. A short write is counted as dropped, never retried (half a line would corrupt the
 * file for every reader). `append` never throws and never takes a lock: a log that can stop a merge is worse than a
 * missing line.
 */
const fs = require('fs');
const path = require('path');

const LINE_MAX = 64 * 1024;
const PROC = (() => {
  const base = path.basename(process.argv[1] || 'node').replace(/\.(mjs|cjs|js)$/, '');
  return base.length > 40 ? base.slice(0, 40) : base;
})();

let counter = 0;
let dropped = 0;
let warned = false;
// The channel is off until a command configures it from the profile; a library call with the key off writes nothing.
let config = { on: false, root: null, lockEvents: 'faults', ctx: {} };

/** Turn the channel on for this process: `root` is the orchestrator store, `ctx` names the command (`cmd`, `run`, `lane`). */
function configure({ on = true, root = null, lockEvents = 'faults', ctx = {} } = {}) {
  config = { on: !!on && !!root, root, lockEvents: lockEvents === 'all' ? 'all' : 'faults', ctx: { ...ctx } };
  return config;
}
const isOn = () => config.on;
const settings = () => ({ ...config, ctx: { ...config.ctx } });

/** `<root>/events/<YYYY-MM-DD>.jsonl` for `now` (UTC day). */
const dayFile = (root, now = Date.now()) => path.join(root, 'events', `${new Date(now).toISOString().slice(0, 10)}.jsonl`);

/** Every day file under `<root>/events/`, oldest first. */
function dayFiles(root) {
  try {
    return fs
      .readdirSync(path.join(root, 'events'))
      .filter((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n))
      .sort()
      .map((n) => path.join(root, 'events', n));
  } catch (_) {
    return [];
  }
}

/** Cut `data` to its first keys until the line fits LINE_MAX; `truncated: true` says so. */
function fit(env) {
  let line = JSON.stringify(env);
  if (Buffer.byteLength(line) <= LINE_MAX) return line;
  const keys = Object.keys(env.data || {});
  const data = {};
  for (const k of keys) {
    const next = { ...data, [k]: env.data[k] };
    const candidate = JSON.stringify({ ...env, data: next, truncated: true });
    if (Buffer.byteLength(candidate) > LINE_MAX) break;
    data[k] = env.data[k];
  }
  line = JSON.stringify({ ...env, data, truncated: true });
  if (Buffer.byteLength(line) > LINE_MAX) line = JSON.stringify({ ...env, data: {}, truncated: true });
  return line;
}

function envelope(kind, data, { by, ctx } = {}) {
  const c = { ...config.ctx, ...(ctx || {}) };
  const env = { v: 1, ts: new Date().toISOString(), kind, by: { proc: (by && by.proc) || PROC, pid: (by && by.pid) || process.pid } };
  if (c.run) env.run = c.run;
  if (c.lane) env.lane = c.lane;
  if (c.cmd) env.cmd = c.cmd;
  env.id = `${process.pid}-${++counter}`;
  env.data = data && typeof data === 'object' ? data : {};
  return env;
}

/** One write of one line. Returns the bytes written, or -1. Never throws. */
function writeLine(file, line) {
  let fd = null;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fd = fs.openSync(file, 'a', 0o600);
    const buf = Buffer.from(line + '\n', 'utf8');
    const n = fs.writeSync(fd, buf, 0, buf.length);
    return n === buf.length ? n : -1;
  } catch (_) {
    return -1;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch (_) {
        /* nothing to do */
      }
    }
  }
}

/**
 * Append one event to `file`. Returns true when the whole line landed. A failed or short write counts as dropped,
 * prints one stderr line per process, and the next append that lands is preceded by a `bus.dropped` line.
 */
function append(file, kind, data, opts = {}) {
  if (dropped && kind !== 'bus.dropped') {
    const n = dropped;
    if (writeLine(file, fit(envelope('bus.dropped', { count: n }, opts))) > 0) dropped -= n;
  }
  const ok = writeLine(file, fit(envelope(kind, data, opts))) > 0;
  if (!ok) {
    dropped += 1;
    if (!warned) {
      warned = true;
      process.stderr.write(`event-bus: could not append ${kind} to ${file}; counting it as dropped (one line per process)\n`);
    }
  }
  return ok;
}

/** Append to the store's day file when the channel is on; a no-op otherwise. */
function emit(kind, data, opts = {}) {
  if (!config.on) return false;
  return append(dayFile(config.root), kind, data, opts);
}

/** What a lock event does under the current `lockEvents`: `faults` drops `lock.acquire`. */
function wantsLockEvent(kind) {
  if (!config.on) return false;
  return kind !== 'lock.acquire' || config.lockEvents === 'all';
}

/** The count of lines dropped by this process since the last `bus.dropped` line. */
const droppedCount = () => dropped;

/* ── the reader ───────────────────────────────────────────────────────────────────────────────────────────────── */

const sizeOf = (file) => {
  try {
    return fs.statSync(file).size;
  } catch (_) {
    return 0;
  }
};

/** Complete lines appended to `file` after byte `from`, and the offset just past the last one. */
function newLines(file, from) {
  const size = sizeOf(file);
  if (size <= from) return { lines: [], offset: from };
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(size - from);
    fs.readSync(fd, buf, 0, buf.length, from);
    const end = buf.lastIndexOf(0x0a);
    if (end < 0) return { lines: [], offset: from }; // a half-written line: wait for the rest
    return { lines: buf.subarray(0, end).toString('utf8').split(/\r?\n/).filter(Boolean), offset: from + end + 1 };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * One raw line as events: the envelope, a 1.0 `{at, type}` line (mapped), or a line recovered after a torn prefix
 * (parse from the first `{"v":` after the failure). Returns { events, corrupt, unrecognised }.
 */
function parseLine(raw) {
  const out = { events: [], corrupt: 0, unrecognised: 0 };
  const text = raw.length > LINE_MAX ? raw.slice(0, LINE_MAX) : raw;
  const accept = (j) => {
    if (!j || typeof j !== 'object') return false;
    const kind = typeof j.kind === 'string' ? j.kind : typeof j.type === 'string' ? j.type : null;
    const ts = typeof j.ts === 'string' ? j.ts : typeof j.at === 'string' ? j.at : null;
    if (!kind || !ts) {
      out.unrecognised += 1;
      return true;
    }
    const e = j.v === 1 ? { ...j } : { v: 0, ts, kind, by: null, data: Object.fromEntries(Object.entries(j).filter(([k]) => k !== 'at' && k !== 'type')) };
    e.ts = ts;
    e.kind = kind;
    out.events.push(e);
    return true;
  };
  try {
    accept(JSON.parse(text));
    return out;
  } catch (_) {
    /* fall through: torn or glued */
  }
  const at = text.indexOf('{"v":', 1);
  if (at > 0) {
    try {
      accept(JSON.parse(text.slice(at)));
      out.corrupt += 1; // the prefix before the recovered event
      return out;
    } catch (_) {
      /* the tail is bad too */
    }
  }
  out.corrupt += 1;
  return out;
}

/**
 * Read events from `files` (one path or a list). `cursor` is `{ [file]: offset }` from a previous read; a file that
 * shrank below its offset is read again from 0. Returns { events, corrupt, unrecognised, cursor }: file order inside
 * a file, `ts` across files with file order as the tie-break. `kinds` filters; `since` (ISO) drops older events.
 */
function read(files, { cursor = {}, kinds = null, since = null, max = Infinity } = {}) {
  const list = Array.isArray(files) ? files : [files];
  const next = { ...cursor };
  let corrupt = 0;
  let unrecognised = 0;
  const all = [];
  list.forEach((file, fi) => {
    let from = Number(next[file]) || 0;
    if (sizeOf(file) < from) from = 0;
    const r = newLines(file, from);
    next[file] = r.offset;
    r.lines.forEach((raw, li) => {
      const p = parseLine(raw);
      corrupt += p.corrupt;
      unrecognised += p.unrecognised;
      for (const e of p.events) all.push({ e, fi, li });
    });
  });
  all.sort((a, b) => (a.e.ts < b.e.ts ? -1 : a.e.ts > b.e.ts ? 1 : a.fi - b.fi || a.li - b.li));
  let events = all.map((x) => x.e);
  if (since) events = events.filter((e) => e.ts >= since);
  if (kinds && kinds.length) {
    const set = new Set(kinds);
    events = events.filter((e) => set.has(e.kind));
  }
  if (events.length > max) events = events.slice(events.length - max);
  return { events, corrupt, unrecognised, cursor: next };
}

/** Wait until `file` grows by at least one complete line, or `seconds` pass. Resolves { timedOut, lines, offset }. */
async function waitForLines(file, { seconds, from, pollMs = 200 } = {}) {
  const start = from === undefined ? sizeOf(file) : Number(from);
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const r = newLines(file, start);
    if (r.lines.length) return { timedOut: false, ...r };
    if (Date.now() >= deadline) return { timedOut: true, lines: [], offset: start };
    await new Promise((res) => setTimeout(res, Math.min(pollMs, Math.max(1, deadline - Date.now()))));
  }
}

module.exports = { LINE_MAX, configure, isOn, settings, dayFile, dayFiles, envelope, append, emit, wantsLockEvent, droppedCount, newLines, parseLine, read, waitForLines };
