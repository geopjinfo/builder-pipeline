/**
 * REQ-2090 and REQ-2093 (specs/lock-liveness.spec.md): the orchestrator store's lock rule reads the holder's pid.
 * A dead holder is taken over at once, by one waiter; a live holder is never taken over, however old the lock; a
 * body with no pid keeps the 60 s age rule. `orch locks` and `orch status` say who holds what.
 */
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { orch, profileText, tmp, PACK } from './fixtures/orch/rig.mjs';

const require = createRequire(import.meta.url);
const store = require(join(PACK, 'scripts', 'lib', 'orch-store.cjs'));
const STORE = join(PACK, 'scripts', 'lib', 'orch-store.cjs');

/** A pid that ran and is gone: a child that exits at once. */
function deadPid() {
  const r = spawnSync(process.execPath, ['-e', 'process.exit(0)']);
  assert.equal(r.status, 0);
  return r.pid;
}

const ageTo = (file, ms) => {
  const t = new Date(Date.now() - ms);
  utimesSync(file, t, t);
};

/** Run `withLock` in a child: it appends `<pid> in <ms>` and `<pid> out <ms>` to `log` while holding the lock. */
function waiter(lock, log, { holdMs = 400, waitMs = 3000 } = {}) {
  const code = `const s = require(${JSON.stringify(STORE)}); const fs = require('fs');
    const t0 = Date.now();
    try {
      s.withLock(${JSON.stringify(lock)}, () => {
        fs.appendFileSync(${JSON.stringify(log)}, process.pid + ' in ' + Date.now() + '\\n');
        const end = Date.now() + ${holdMs}; while (Date.now() < end) {}
        fs.appendFileSync(${JSON.stringify(log)}, process.pid + ' out ' + Date.now() + '\\n');
      }, { waitMs: ${waitMs} });
      process.stdout.write('OK ' + (Date.now() - t0));
    } catch (e) { process.stdout.write((e.code || 'ERR') + ' ' + e.message); process.exit(3); }`;
  return spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'pipe'] });
}

const finished = (child) =>
  new Promise((resolve) => {
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (status) => resolve({ status, out }));
  });

describe('REQ-2090 the lock rule reads the holder pid', () => {
  test('red: AC-2090a a lock held by a live pid is never taken over, whatever its age — the waiter gets LOCK_BUSY naming the pid', async () => {
    const dir = tmp('live');
    const lock = join(dir, 'merge.lock');
    writeFileSync(lock, `${process.pid} ${new Date().toISOString()}\n`); // this test process is the live holder
    ageTo(lock, 90000);
    const r = await finished(waiter(lock, join(dir, 'log'), { waitMs: 1200 }));
    assert.equal(r.status, 3, r.out);
    assert.match(r.out, new RegExp(`^LOCK_BUSY lock busy: .*merge\\.lock \\(pid ${process.pid} alive, held \\d+ s\\)`));
    assert.equal(readFileSync(lock, 'utf8').split(' ')[0], String(process.pid), 'the live lock is still ours');
    assert.equal(existsSync(join(dir, 'log')), false);
  });

  test('red: AC-2090b a lock left by a dead pid is taken over at once, and of two waiters exactly one holds it at a time', async () => {
    const dir = tmp('dead');
    const lock = join(dir, 'state.lock');
    const log = join(dir, 'log');
    const pid = deadPid();
    if (store.pidAlive(pid)) return; // the pid was reused by another process on this host; the rule is right to wait
    writeFileSync(lock, `${pid} ${new Date().toISOString()}\n`); // 0 s old: age plays no part for a dead holder
    const [a, b] = await Promise.all([finished(waiter(lock, log)), finished(waiter(lock, log))]);
    assert.equal(a.status, 0, a.out);
    assert.equal(b.status, 0, b.out);
    const lines = readFileSync(log, 'utf8').trim().split('\n');
    assert.equal(lines.length, 4, lines.join(' | '));
    const order = lines.map((l) => l.split(' ')[1]);
    assert.deepEqual(order, ['in', 'out', 'in', 'out'], `the holds never overlap: ${lines.join(' | ')}`);
    assert.notEqual(lines[0].split(' ')[0], lines[2].split(' ')[0], 'both waiters held it, one after the other');
    assert.equal(existsSync(lock), false, 'released');
    assert.equal(existsSync(`${lock}.guard`), false, 'the guard is removed');
  });

  test('red: AC-2090c a lock with no pid in its body keeps the age rule: busy under 60 s, taken over after', () => {
    const dir = tmp('nopid');
    const lock = join(dir, 'claims.lock');
    writeFileSync(lock, 'dead');
    ageTo(lock, 10000);
    assert.throws(() => store.withLock(lock, () => 'ran', { waitMs: 300 }), (e) => e.code === 'LOCK_BUSY' && /no pid in the lock, 10 s old/.test(e.message));
    ageTo(lock, 120000);
    assert.equal(store.withLock(lock, () => 'ran', { waitMs: 300 }), 'ran');
    assert.equal(existsSync(lock), false);
    writeFileSync(lock, ''); // torn: an empty body
    ageTo(lock, 120000);
    assert.equal(store.withLock(lock, () => 'ran again', { waitMs: 300 }), 'ran again');
  });

  test('red: AC-2090d the holder check: this process is alive, an exited child is dead, EPERM counts as alive; a JSON body (the credit runner) is read too', () => {
    assert.equal(store.pidAlive(process.pid), true);
    const gone = deadPid();
    if (!store.pidAlive(gone)) assert.equal(store.pidAlive(gone), false);
    const realKill = process.kill;
    process.kill = () => {
      const e = new Error('EPERM');
      e.code = 'EPERM';
      throw e;
    };
    try {
      assert.equal(store.pidAlive(1), true, 'a pid under another user exists, so it is alive');
    } finally {
      process.kill = realKill;
    }
    const dir = tmp('bodies');
    const lock = join(dir, 'runner.lock');
    writeFileSync(lock, JSON.stringify({ pid: 424242, at: '2026-12-29T10:00:00Z' }));
    const dead = store.inspectLock(lock, { alive: () => false });
    assert.deepEqual([dead.pid, dead.at, dead.holder, dead.takeover], [424242, '2026-12-29T10:00:00Z', 'dead', true]);
    const alive = store.inspectLock(lock, { alive: () => true });
    assert.deepEqual([alive.holder, alive.takeover], ['alive', false]);
    assert.equal(store.inspectLock(join(dir, 'missing.lock')), null);
    assert.deepEqual(store.parseLockBody('4812 2026-12-29T10:00:00Z'), { pid: 4812, at: '2026-12-29T10:00:00Z' });
    assert.deepEqual(store.parseLockBody('{"pid":"x"}'), { pid: null, at: null });
  });

  test('red: AC-2090f a takeover reads the body again under the guard: a lock a new live holder created since the first read is left alone; a guard left by a dead taker-over is removed', () => {
    const dir = tmp('again');
    const lock = join(dir, 'state.lock');
    const dead = deadPid();
    if (store.pidAlive(dead)) return;
    writeFileSync(lock, `${dead} ${new Date().toISOString()}\n`);
    const held = store.inspectLock(lock);
    assert.equal(held.takeover, true);
    // between the read and the takeover, the winner of the race removed the dead lock and created its own
    writeFileSync(lock, `${process.pid} ${new Date().toISOString()}\n`);
    assert.equal(store.takeOverLock(lock, held), false);
    assert.equal(readFileSync(lock, 'utf8').split(' ')[0], String(process.pid), 'the live lock stays');
    assert.equal(existsSync(`${lock}.guard`), false);
    // the plain case: still the dead holder → removed
    writeFileSync(lock, `${dead} ${new Date().toISOString()}\n`);
    assert.equal(store.takeOverLock(lock, held), true);
    assert.equal(existsSync(lock), false);
    // a guard held by a live process makes the caller look again; one left by a dead process is removed and the caller looks again
    writeFileSync(lock, `${dead} x\n`);
    writeFileSync(`${lock}.guard`, `${process.pid} x\n`);
    assert.equal(store.takeOverLock(lock, held), false);
    assert.equal(existsSync(`${lock}.guard`), true);
    writeFileSync(`${lock}.guard`, `${dead} x\n`);
    assert.equal(store.takeOverLock(lock, held), false);
    assert.equal(existsSync(`${lock}.guard`), false, 'the dead guard is gone');
    assert.equal(store.takeOverLock(lock, held), true);
  });

  test('red: AC-2090e the merge lock keeps its options: a live holder makes the second merge LOCK_BUSY after its 2 s wait, never a second merge', () => {
    const dir = tmp('mergeopts');
    const lock = join(dir, 'merge.lock');
    writeFileSync(lock, `${process.pid} ${new Date().toISOString()}\n`);
    ageTo(lock, 7 * 60 * 60 * 1000); // older than the 6 h the merge passes as staleMs
    const t0 = Date.now();
    assert.throws(() => store.withLock(lock, () => 'merged', { waitMs: 500, staleMs: 6 * 60 * 60 * 1000 }), (e) => e.code === 'LOCK_BUSY');
    assert.ok(Date.now() - t0 >= 450);
    assert.equal(existsSync(lock), true);
  });
});

describe('REQ-2093 orch locks and the status lines', () => {
  function project({ run = false } = {}) {
    const dir = tmp('proj');
    writeFileSync(join(dir, 'PIPELINE_PROFILE.md'), profileText({ orchestrator: {} }));
    const root = join(dir, 'orch');
    mkdirSync(join(root, 'credit-targets'), { recursive: true });
    if (run) mkdirSync(join(root, 'runs', 'r1'), { recursive: true });
    return { dir, root };
  }

  test('red: AC-2093a every lock under the store is listed with pid, alive or dead, age and what the rule does; none held says so', () => {
    const { dir, root } = project({ run: true });
    const none = orch(dir, root, ['locks']);
    assert.equal(none.status, 0, none.out);
    assert.match(none.stdout, /^locks: none held\n$/);
    const pid = deadPid();
    if (store.pidAlive(pid)) return;
    writeFileSync(join(root, 'merge.lock'), `${process.pid} 2026-12-29T11:02:00.000Z\n`);
    writeFileSync(join(root, 'runs', 'r1', 'state.lock'), `${pid} 2026-12-29T11:40:00.000Z\n`);
    writeFileSync(join(root, 'claims.lock'), 'dead');
    ageTo(join(root, 'claims.lock'), 20000);
    writeFileSync(join(root, 'credit-targets', 'abc.lock'), JSON.stringify({ pid, at: '2026-12-29T12:00:00.000Z' }));
    writeFileSync(join(root, 'credit-targets', 'abc.lock.guard'), `${process.pid} 2026-12-29T12:00:01.000Z\n`);
    writeFileSync(join(root, 'notes.txt'), 'not a lock');
    const r = orch(dir, root, ['locks']);
    assert.equal(r.status, 0, r.out);
    const lines = r.stdout.trim().split('\n');
    assert.deepEqual(lines.map((l) => l.split(' · ')[0]), ['locks: claims.lock', 'locks: credit-targets/abc.lock', 'locks: credit-targets/abc.lock.guard', 'locks: merge.lock', 'locks: runs/r1/state.lock']);
    // the file is aged 20 s and the command spawn can take over a second on Windows, so the age reads 20 or 21 s
    assert.match(lines[0], /^locks: claims\.lock · no pid in the lock · 2[01] s old · taken over after 60 s$/);
    assert.match(lines[3], new RegExp(`^locks: merge\\.lock · pid ${process.pid} alive · \\d+ s old \\(since 2026-12-29T11:02:00\\.000Z\\) · held; never taken over while the pid runs$`));
    assert.match(lines[1], new RegExp(`^locks: credit-targets/abc\\.lock · pid ${pid} dead · \\d+ s old \\(since 2026-12-29T12:00:00\\.000Z\\) · next taker takes it over$`));
    assert.match(lines[4], new RegExp(`^locks: runs/r1/state\\.lock · pid ${pid} dead`));
    const j = orch(dir, root, ['locks', '--json']);
    assert.equal(j.status, 0, j.out);
    const locks = JSON.parse(j.stdout);
    assert.deepEqual(locks.map((l) => [l.name, l.holder, l.takeover]), [['claims.lock', 'unknown', false], ['credit-targets/abc.lock', 'dead', true], ['credit-targets/abc.lock.guard', 'alive', false], ['merge.lock', 'alive', false], ['runs/r1/state.lock', 'dead', true]]);
    assert.ok(locks.every((l) => Number.isInteger(l.ageMs) && !('file' in l)), 'relative names only');
  });

  test('red: AC-2093b orch status prints the same lock lines, with and without runs', () => {
    const { dir, root } = project();
    writeFileSync(join(root, 'merge.lock'), `${process.pid} 2026-12-29T11:02:00.000Z\n`);
    const r = orch(dir, root, ['status']);
    assert.equal(r.status, 0, r.out);
    assert.match(r.stdout, new RegExp(`\\nlocks: merge\\.lock · pid ${process.pid} alive · `));
    assert.equal(r.stdout.match(/\nlocks: /g).length, 1);
  });
});
