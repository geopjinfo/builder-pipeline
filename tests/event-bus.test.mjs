/**
 * The event channel (specs/event-channel.spec.md REQ-2089, REQ-2091, REQ-2094, REQ-2096, REQ-2097; AM-38 to
 * lock-liveness REQ-2090): one envelope, one append, one reader; lock and claim events behind `features.eventBus`;
 * day files; off means nothing is loaded and nothing is written.
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { lanes, orch, profileText, tmp, PACK } from './fixtures/orch/rig.mjs';

const require = createRequire(import.meta.url);
const bus = require(join(PACK, 'scripts', 'lib', 'event-bus.cjs'));
const BUS = join(PACK, 'scripts', 'lib', 'event-bus.cjs');
const STORE = join(PACK, 'scripts', 'lib', 'orch-store.cjs');
const read = (f) => readFileSync(f, 'utf8');
const lines = (f) => read(f).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const today = () => new Date().toISOString().slice(0, 10);

describe('REQ-2089 the bus module', () => {
  test('red: AC-2089a append writes one envelope per event with the context, LF only; the id is per process', () => {
    const dir = tmp('env');
    const f = join(dir, 'a.jsonl');
    assert.equal(bus.append(f, 'lane.launch', { lane: 'l1' }, { ctx: { run: 'r1', lane: 'l1', cmd: 'claim' } }), true);
    assert.equal(bus.append(f, 'claim.acquire', { owned: 2 }, { ctx: { run: 'r1' } }), true);
    assert.equal(bus.append(f, 'bare', null), true);
    const raw = read(f);
    assert.equal(raw.includes('\r'), false);
    const ev = lines(f);
    assert.equal(ev.length, 3);
    assert.deepEqual([ev[0].v, ev[0].kind, ev[0].run, ev[0].lane, ev[0].cmd, ev[0].by.pid, ev[0].data], [1, 'lane.launch', 'r1', 'l1', 'claim', process.pid, { lane: 'l1' }]);
    assert.match(ev[0].ts, /^\d{4}-\d{2}-\d{2}T.*Z$/);
    assert.equal(ev[1].lane, undefined);
    assert.deepEqual(ev[2].data, {});
    assert.notEqual(ev[0].id, ev[1].id);
    assert.ok(ev.every((e) => e.id.startsWith(`${process.pid}-`)));
    assert.equal(ev[0].sig, undefined);
    assert.equal(ev[0].seq, undefined);
  });

  test('red: AC-2089b a line over 64 KB has its data cut to the first keys and truncated: true', () => {
    const f = join(tmp('big'), 'a.jsonl');
    assert.equal(bus.append(f, 'big', { first: 'kept', blob: 'x'.repeat(100000), last: 'also' }), true);
    const raw = read(f).trimEnd();
    assert.ok(Buffer.byteLength(raw) <= bus.LINE_MAX, `${Buffer.byteLength(raw)} bytes`);
    const e = JSON.parse(raw);
    assert.equal(e.truncated, true);
    assert.equal(e.data.first, 'kept');
    assert.equal(e.data.blob, undefined);
  });

  test('red: AC-2089c read maps 1.0 lines, keeps file order, recovers a glued line, counts corrupt and unrecognised, never drops a parseable event', () => {
    const f = join(tmp('read'), 'events.jsonl');
    writeFileSync(f, ['{"at":"2026-12-29T10:00:00Z","type":"lane.launch","lane":"l1"}', '{"ts":"2026-12-29T10:00:01Z","kind":"step"}', '{"v":1,"ts":"2026-12-29T10:00:02Z","ki{"v":1,"ts":"2026-12-29T10:00:03Z","kind":"glued","by":{"proc":"t","pid":1},"id":"1-1","data":{}}', '{"kind":"zzz"}', 'not json', '{"v":1,"ts":"2026-12-29T09:00:00Z","kind":"early","by":{"proc":"t","pid":1},"id":"1-2","data":{"n":1}}'].join('\n') + '\n');
    const r = bus.read(f);
    assert.deepEqual(r.events.map((e) => e.kind), ['early', 'lane.launch', 'step', 'glued']);
    assert.deepEqual([r.events[1].v, r.events[1].data], [0, { lane: 'l1' }]);
    assert.equal(r.corrupt, 2, 'the glued prefix and the non-JSON line');
    assert.equal(r.unrecognised, 1);
    assert.equal(r.cursor[f], statSync(f).size);
    assert.deepEqual(bus.read(f, { cursor: r.cursor }).events, [], 'nothing new after the cursor');
    assert.deepEqual(bus.read(f, { kinds: ['step', 'early'] }).events.map((e) => e.kind), ['early', 'step']);
    assert.deepEqual(bus.read(f, { since: '2026-12-29T10:00:01Z' }).events.map((e) => e.kind), ['step', 'glued']);
    assert.deepEqual(bus.read(f, { max: 1 }).events.map((e) => e.kind), ['glued']);
  });

  test('red: AC-2089d a write that cannot land is counted, printed once, never thrown; the next good append carries bus.dropped', () => {
    const script = `const b = require(${JSON.stringify(BUS)}); const fs = require('fs');
      const dir = process.argv[1]; const bad = dir + '/nodir/x/a.jsonl';
      fs.mkdirSync(dir + '/nodir', { recursive: true }); fs.writeFileSync(dir + '/nodir/x', 'a file, not a folder');
      const r1 = b.append(bad, 'one', {}); const r2 = b.append(bad, 'two', {});
      const good = dir + '/ok.jsonl'; const r3 = b.append(good, 'three', {});
      process.stdout.write(JSON.stringify({ r1, r2, r3, dropped: b.droppedCount(), lines: fs.readFileSync(good, 'utf8').trim().split('\\n').map((l) => JSON.parse(l)) }));`;
    const dir = tmp('drop');
    const r = spawnSync(process.execPath, ['-e', script, dir], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const o = JSON.parse(r.stdout);
    assert.deepEqual([o.r1, o.r2, o.r3, o.dropped], [false, false, true, 0]);
    assert.deepEqual(o.lines.map((l) => [l.kind, l.data]), [['bus.dropped', { count: 2 }], ['three', {}]]);
    assert.equal(r.stderr.split('\n').filter((l) => l.includes('event-bus: could not append')).length, 1, r.stderr);
  });

  test('red: AC-2089e three files merge by ts; equal ts keep file order; the run reader (orch wait) still works', () => {
    const dir = tmp('merge');
    const a = join(dir, 'a.jsonl');
    const b = join(dir, 'b.jsonl');
    writeFileSync(a, ['{"v":1,"ts":"2026-12-29T10:00:00Z","kind":"a1","by":null,"id":"1","data":{}}', '{"v":1,"ts":"2026-12-29T10:00:05Z","kind":"a2","by":null,"id":"2","data":{}}', '{"v":1,"ts":"2026-12-29T10:00:05Z","kind":"a3","by":null,"id":"3","data":{}}'].join('\n') + '\n');
    writeFileSync(b, ['{"v":1,"ts":"2026-12-29T10:00:02Z","kind":"b1","by":null,"id":"4","data":{}}', '{"v":1,"ts":"2026-12-29T10:00:05Z","kind":"b2","by":null,"id":"5","data":{}}'].join('\n') + '\n');
    assert.deepEqual(bus.read([a, b]).events.map((e) => e.kind), ['a1', 'b1', 'a2', 'a3', 'b2']);
    const r = bus.newLines(a, 0);
    assert.equal(r.lines.length, 3);
    writeFileSync(a, read(a) + '{"half');
    assert.equal(bus.newLines(a, r.offset).lines.length, 0, 'a half line waits');
  });
});

/* ── a configured store: lock and claim events (AM-38, REQ-2091) ───────────────────────────────────────────── */

function project(features = {}) {
  const dir = tmp('proj');
  writeFileSync(join(dir, 'PIPELINE_PROFILE.md'), profileText({ orchestrator: { target: 'dev' }, extraFeatures: features }));
  return { dir, root: join(dir, 'orch') };
}
const ON = { eventBus: { state: 'experimental-on' } };
const dayFile = (root) => join(root, 'events', `${today()}.jsonl`);

/**
 * A child that takes `lock` through withLock with the channel on, holding `holdMs`. With `afterFile`, the hold is
 * counted from the moment that file appears (at most 8 s of waiting for it): the waiter's start-up on a loaded
 * runner can take longer than a fixed hold, and the wait it measures must not depend on it.
 */
function holder(root, lock, holdMs, extra = '', afterFile = null) {
  const gate = afterFile ? `const gate = Date.now() + 8000; while (!require('node:fs').existsSync(${JSON.stringify(afterFile)}) && Date.now() < gate) {}` : '';
  const code = `const s = require(${JSON.stringify(STORE)}); const b = require(${JSON.stringify(BUS)});
    b.configure({ root: ${JSON.stringify(root)}, lockEvents: process.env.LOCK_EVENTS || 'faults', ctx: { cmd: 'test' } });
    ${extra}
    try { s.withLock(${JSON.stringify(lock)}, () => { ${gate} const end = Date.now() + ${holdMs}; while (Date.now() < end) {} }, { waitMs: 4000 }); process.stdout.write('OK'); }
    catch (e) { process.stdout.write(e.code || 'ERR'); process.exit(3); }`;
  return spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BUILDER_EVENT_BUS_ON: '1' } });
}
const done = (c) => new Promise((res) => {
  let out = '';
  c.stdout.on('data', (d) => (out += d));
  c.on('close', (status) => res({ status, out }));
});

describe('AM-38 lock events through withLock', () => {
  test('red: AC-2090e faults only by default: a 10 ms hold writes nothing, a 1.5 s hold writes lock.release; lockEvents all adds lock.acquire', () => {
    const root = tmp('lockev');
    const lock = join(root, 'state.lock');
    process.env.BUILDER_EVENT_BUS_ON = '1';
    try {
      bus.configure({ root, lockEvents: 'faults', ctx: { cmd: 'test', run: 'r9' } });
      const store = require(STORE);
      store.withLock(lock, () => {});
      assert.equal(existsSync(dayFile(root)), false, 'a short hold writes nothing');
      store.withLock(lock, () => {
        const end = Date.now() + 1100;
        while (Date.now() < end) {}
      });
      let ev = lines(dayFile(root));
      assert.deepEqual(ev.map((e) => [e.kind, e.run, e.cmd, e.data.lock]), [['lock.release', 'r9', 'test', 'state.lock']]);
      assert.ok(ev[0].data.heldMs >= 1000);
      bus.configure({ root, lockEvents: 'all', ctx: { cmd: 'test' } });
      store.withLock(lock, () => {});
      ev = lines(dayFile(root));
      assert.deepEqual(ev.map((e) => e.kind), ['lock.release', 'lock.acquire']);
      assert.equal(ev[1].data.waitedMs >= 0, true);
    } finally {
      delete process.env.BUILDER_EVENT_BUS_ON;
      bus.configure({ on: false });
    }
  });

  test('red: AC-2090f a wait over 1 s writes lock.wait once, a give-up writes lock.busy, a dead holder writes lock.takeover with pidAlive false', async () => {
    const root = tmp('lockev2');
    const lock = join(root, 'merge.lock');
    // a holds for 1.5 s counted from the moment b says it is about to wait, so b's wait is over 1 s whatever b's
    // start-up took (a fixed 3 s hold lost that race on a loaded ubuntu runner, CI 1 January)
    const started = join(root, 'b-started');
    const a = holder(root, lock, 1500, '', started);
    // b starts only once a holds the lock: a child's start-up on the Windows runner can take longer than the hold
    for (let i = 0; i < 100 && !existsSync(lock); i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(existsSync(lock), 'a took the lock');
    const b = holder(root, lock, 10, `require('node:fs').writeFileSync(${JSON.stringify(started)}, '');`);
    const [ra, rb] = await Promise.all([done(a), done(b)]);
    assert.equal(ra.out, 'OK');
    assert.equal(rb.out, 'OK');
    let ev = lines(dayFile(root));
    assert.deepEqual(ev.map((e) => e.kind), ['lock.wait', 'lock.release'], JSON.stringify(ev));
    assert.deepEqual([ev[0].data.lock, ev[0].data.pidAlive, ev[0].by.pid], ['merge.lock', true, b.pid]);
    assert.ok(ev[0].data.waitedMs >= 1000 && ev[0].data.heldBy === a.pid);
    // a live holder that outlasts the wait: lock.busy
    writeFileSync(lock, `${process.pid} ${new Date().toISOString()}\n`);
    const c = spawn(process.execPath, ['-e', `const s = require(${JSON.stringify(STORE)}); require(${JSON.stringify(BUS)}).configure({ root: ${JSON.stringify(root)} }); try { s.withLock(${JSON.stringify(lock)}, () => {}, { waitMs: 1300 }); } catch (e) { process.stdout.write(e.code); }`], { env: { ...process.env, BUILDER_EVENT_BUS_ON: '1' } });
    assert.equal((await done(c)).out, 'LOCK_BUSY');
    ev = lines(dayFile(root));
    assert.deepEqual(ev.slice(2).map((e) => e.kind), ['lock.wait', 'lock.busy']);
    assert.equal(ev[3].data.heldBy, process.pid);
    // a dead holder: lock.takeover
    const dead = spawnSync(process.execPath, ['-e', 'process.exit(0)']).pid;
    writeFileSync(lock, `${dead} ${new Date().toISOString()}\n`);
    if (require(STORE).pidAlive(dead)) return;
    assert.equal((await done(holder(root, lock, 10))).out, 'OK');
    ev = lines(dayFile(root));
    const t = ev.at(-1);
    assert.deepEqual([t.kind, t.data.lock, t.data.fromPid, t.data.pidAlive], ['lock.takeover', 'merge.lock', dead, false]);
    assert.ok(Number.isInteger(t.data.ageMs));
  });

  test('red: AC-2097a with the key off the module is never loaded by the orch suites, and no events/ folder appears', () => {
    const script = `const s = require(${JSON.stringify(STORE)}); const c = require(${JSON.stringify(join(PACK, 'scripts', 'lib', 'orch-claims.cjs'))});
      const l = require(${JSON.stringify(join(PACK, 'scripts', 'lib', 'orch-lease.cjs'))});
      const root = process.argv[1]; s.withLock(root + '/x.lock', () => {}); c.claim(root, { runId: 'r1', lane: 'l1', owned: ['a.ts'] }); c.release(root, { runId: 'r1' });
      process.stdout.write(JSON.stringify({ loaded: Object.keys(require.cache).some((k) => k.endsWith('event-bus.cjs')), events: require('fs').existsSync(root + '/events'), lease: typeof l.waitForEvents }));`;
    const root = tmp('off');
    const env = { ...process.env };
    delete env.BUILDER_EVENT_BUS_ON;
    const r = spawnSync(process.execPath, ['-e', script, root], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), { loaded: false, events: false, lease: 'function' });
  });
});

describe('REQ-2091, REQ-2097 the orchestrator with the key on and off', () => {
  const seq = (dir, root) => {
    const lanesFile = join(dir, 'lanes.json');
    writeFileSync(lanesFile, JSON.stringify(lanes(2)));
    return [orch(dir, root, ['init', 'r1', '--lanes', lanesFile, '--mode', 'parallel', '--repo', dir])];
  };

  test('red: AC-2091a claim events: acquire, acquire, refused with the conflict; claims.json reads as before', () => {
    const { dir, root } = project(ON);
    mkdirSync(root, { recursive: true });
    const claims = require(join(PACK, 'scripts', 'lib', 'orch-claims.cjs'));
    process.env.BUILDER_EVENT_BUS_ON = '1';
    try {
      bus.configure({ root, ctx: { cmd: 'claim' } });
      assert.equal(claims.claim(root, { runId: 'r1', lane: 'l1', owned: ['src/a.ts'], hot: ['CHANGELOG.md'] }).ok, true);
      assert.equal(claims.claim(root, { runId: 'r1', lane: 'l2', owned: ['src/b.ts'] }).ok, true);
      const refused = claims.claim(root, { runId: 'r2', lane: 'l1', owned: ['src/a.ts'] });
      assert.equal(refused.ok, false);
      assert.equal(claims.release(root, { runId: 'r1', lane: 'l2' }), 1);
      assert.equal(claims.release(root, { runId: 'r1', lane: 'l2' }), 0, 'a second release of nothing writes no line');
      const ev = lines(dayFile(root));
      assert.deepEqual(ev.map((e) => [e.kind, e.run, e.lane]), [['claim.acquire', 'r1', 'l1'], ['claim.acquire', 'r1', 'l2'], ['claim.refused', 'r2', 'l1'], ['claim.release', 'r1', 'l2']]);
      assert.deepEqual(ev[0].data, { owned: 1, hot: 1 });
      assert.deepEqual(ev[2].data.conflicts, [{ file: 'src/a.ts', heldBy: 'r1/l1', pattern: 'src/a.ts' }]);
      assert.deepEqual(ev[3].data, { count: 1 });
      const db = JSON.parse(read(join(root, 'claims.json')));
      assert.deepEqual(db.claims.map((c) => [c.runId, c.lane, c.pattern, c.hot]), [['r1', 'l1', 'src/a.ts', false], ['r1', 'l1', 'CHANGELOG.md', true]]);
      assert.deepEqual(Object.keys(db), ['claims']);
    } finally {
      delete process.env.BUILDER_EVENT_BUS_ON;
      bus.configure({ on: false });
    }
    assert.equal(existsSync(join(dir, 'x')), false);
  });

  test('red: AC-2091b orch status names a stale claim (a MERGED lane, a missing run) and says what frees it; a LAUNCHED lane prints nothing', () => {
    const { dir, root } = project();
    const [init] = seq(dir, root);
    assert.equal(init.status, 0, init.out);
    const state = require(join(PACK, 'scripts', 'lib', 'orch-state.cjs'));
    const claims = require(join(PACK, 'scripts', 'lib', 'orch-claims.cjs'));
    claims.claim(root, { runId: 'r1', lane: 'l1', owned: ['f1.ts'] });
    claims.claim(root, { runId: 'r1', lane: 'l2', owned: ['f2.ts'] });
    claims.claim(root, { runId: 'gone', lane: 'l1', owned: ['f9.ts'] });
    state.setLane(root, 'r1', 'l1', { status: 'LAUNCHED', sessionId: 's1' });
    state.setLane(root, 'r1', 'l2', { status: 'MERGED' });
    const r = orch(dir, root, ['status']);
    assert.equal(r.status, 0, r.out);
    assert.match(r.stdout, /\nclaims: stale r1\/l2 f2\.ts — lane MERGED; orch release-stale --apply once the new lane owns the work\n/);
    assert.match(r.stdout, /\nclaims: stale gone\/l1 f9\.ts — run not found;/);
    assert.doesNotMatch(r.stdout, /claims: stale r1\/l1/);
  });

  test('red: AC-2097b the key on: an init, claim and set sequence writes the same files as the key off, plus the day file; orch events reads it', () => {
    const run = (features) => {
      const { dir, root } = project(features);
      const [init] = seq(dir, root);
      assert.equal(init.status, 0, init.out);
      const c = orch(dir, root, ['claim', 'r1', 'l1']);
      assert.equal(c.status, 0, c.out);
      const s = orch(dir, root, ['set', 'r1', 'l1', 'status=LAUNCHED', 'sessionId=s1']);
      assert.equal(s.status, 0, s.out);
      const tree = [];
      const walk = (d, rel) => {
        for (const n of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
          const p = `${rel}${n.name}`;
          if (n.isDirectory()) walk(join(d, n.name), `${p}/`);
          else tree.push(p);
        }
      };
      walk(root, '');
      return { dir, root, tree };
    };
    const off = run({ eventBus: { state: 'experimental-off' } });
    const on = run(ON);
    const dayName = `events/${today()}.jsonl`;
    assert.deepEqual(on.tree.filter((f) => f !== dayName), off.tree, 'the key changes nothing but the day file');
    assert.ok(on.tree.includes(dayName), on.tree.join(','));
    assert.ok(off.tree.includes('claims.json') && off.tree.includes('runs/r1/state.json') && off.tree.includes('runs/r1/events.jsonl'));
    // the same state after the normaliser (times)
    const norm = (x) => JSON.stringify(JSON.parse(read(join(x.root, 'runs', 'r1', 'state.json'))), (k, v) => (typeof v === 'string' ? (/^\d{4}-\d{2}-\d{2}T/.test(v) ? 'T' : v.split(x.dir).join('<dir>')) : v));
    assert.equal(norm(on), norm(off));
    const ev = lines(join(on.root, dayName));
    assert.deepEqual(ev.map((e) => [e.kind, e.cmd, e.run, e.lane]), [['claim.acquire', 'claim', 'r1', 'l1']]);
    const list = orch(on.dir, on.root, ['events']);
    assert.equal(list.status, 0, list.out);
    assert.match(list.stdout, /^\S+Z  claim\.acquire {4}orch\/\d+  r1\/l1  \{"owned":1,"hot":0\}\nevents 1 · corrupt 0 · unrecognised 0\n$/);
    const j = orch(on.dir, on.root, ['events', '--run', 'r1', '--json']);
    const o = JSON.parse(j.stdout);
    assert.ok(o.events.length > 1 && o.events.some((e) => e.kind === 'claim.acquire') && o.events.some((e) => e.v === 0 && e.kind === 'run.init'), JSON.stringify(o.events.map((e) => e.kind)));
    assert.deepEqual(Object.keys(o.cursor).sort(), [dayName, 'runs/r1/events.jsonl']);
    const none = orch(off.dir, off.root, ['events']);
    assert.match(none.stdout, /events 0 · corrupt 0 · unrecognised 0 · no day file yet/);
  });

  test('red: AC-2097c the key is registered on with lockEvents faults, in the registry and the template; features prints the line', () => {
    const profile = require(join(PACK, 'scripts', 'lib', 'profile.cjs'));
    assert.deepEqual(profile.FEATURES.eventBus, { defaults: { state: 'on', lockEvents: 'faults', seatEvents: true }, requires: [], experiment: '§32' });
    assert.match(read(join(PACK, 'PIPELINE_PROFILE.template.md')), /"eventBus":\s*\{ "state": "on", "lockEvents": "faults", "seatEvents": true \}/);
    assert.equal(profile.feature(profile.DEFAULTS, 'eventBus').line, 'eventBus: on');
    assert.match(read(join(PACK, 'FEATURES.md')), /features\.eventBus/);
    assert.match(read(join(PACK, 'EXPERIMENTS.md')), /^## 32\. .*`eventBus` \(on since 2026-12-31, D249\)$/m);
    const check = spawnSync(process.execPath, [join(PACK, 'scripts', 'experiments.mjs'), '--check'], { cwd: PACK, encoding: 'utf8' });
    assert.equal(check.status, 0, check.stdout + check.stderr);
  });
});

describe('REQ-2094 day files and the sweep', () => {
  test('red: AC-2094a lines land in the UTC day file of their write; nothing is rewritten; read merges days in order', () => {
    const root = tmp('days');
    mkdirSync(join(root, 'events'), { recursive: true });
    writeFileSync(join(root, 'events', '2026-12-27.jsonl'), '{"v":1,"ts":"2026-12-27T23:59:59Z","kind":"old","by":null,"id":"1","data":{}}\n');
    bus.configure({ root, ctx: {} });
    assert.equal(bus.emit('now', { n: 1 }), true);
    bus.configure({ on: false });
    assert.deepEqual(bus.dayFiles(root).map((f) => f.split(/[\\/]/).pop()), ['2026-12-27.jsonl', `${today()}.jsonl`]);
    assert.deepEqual(bus.read(bus.dayFiles(root)).events.map((e) => e.kind), ['old', 'now']);
    assert.equal(read(join(root, 'events', '2026-12-27.jsonl')).split('\n').length, 2, 'the old day file is untouched');
  });

  test('red: AC-2094b run-sweep lists day files older than keepDays and moves them to trash by rename; the module holds no delete', () => {
    const sweep = require(join(PACK, 'scripts', 'lib', 'run-sweep.cjs'));
    const root = tmp('sweep');
    const ev = join(root, '.pipeline', 'orchestrator', 'events');
    mkdirSync(ev, { recursive: true });
    for (const [name, days] of [['2026-12-29.jsonl', 1], ['2026-12-19.jsonl', 10], ['2026-11-19.jsonl', 40]]) {
      writeFileSync(join(ev, name), '{"v":1}\n');
      const t = new Date(Date.now() - days * 86400000);
      utimesSync(join(ev, name), t, t);
    }
    writeFileSync(join(root, '.pipeline', 'orchestrator', 'claims.json'), '{"claims":[]}');
    const items = sweep.scan({ root, roots: ['.pipeline'], keepDays: 30 });
    const logs = items.filter((i) => i.kind === 'event log');
    assert.deepEqual(logs.map((i) => [i.rel, i.verdict]), [['.pipeline/orchestrator/events/2026-11-19.jsonl', 'SWEEP'], ['.pipeline/orchestrator/events/2026-12-19.jsonl', 'KEEP'], ['.pipeline/orchestrator/events/2026-12-29.jsonl', 'KEEP']]);
    assert.equal(items.some((i) => i.rel.endsWith('claims.json')), false, 'the store\'s own files are not items');
    sweep.run({ root, roots: ['.pipeline'], keepDays: 30, apply: true });
    assert.equal(existsSync(join(ev, '2026-11-19.jsonl')), false);
    assert.ok(existsSync(join(ev, '2026-12-19.jsonl')));
    const trash = join(root, 'logs', 'trash', today());
    assert.ok(readdirSync(trash).some((n) => n.includes('2026-11-19.jsonl')), readdirSync(trash).join(','));
    assert.doesNotMatch(read(join(PACK, 'scripts', 'lib', 'run-sweep.cjs')), /rmSync|rmdirSync|unlinkSync/);
  });

  test('red: AC-2094c a reader cursor survives a rotation: the old file is finished, the new one starts at 0, no line is lost or doubled', () => {
    const root = tmp('rot');
    mkdirSync(join(root, 'events'), { recursive: true });
    const d1 = join(root, 'events', '2026-12-28.jsonl');
    const d2 = join(root, 'events', '2026-12-29.jsonl');
    const line = (ts, kind) => `{"v":1,"ts":"${ts}","kind":"${kind}","by":null,"id":"${kind}","data":{}}\n`;
    writeFileSync(d1, line('2026-12-28T23:59:58Z', 'a'));
    let r = bus.read(bus.dayFiles(root));
    assert.deepEqual(r.events.map((e) => e.kind), ['a']);
    writeFileSync(d1, read(d1) + line('2026-12-28T23:59:59Z', 'b'));
    writeFileSync(d2, line('2026-12-29T00:00:00Z', 'c'));
    r = bus.read(bus.dayFiles(root), { cursor: r.cursor });
    assert.deepEqual(r.events.map((e) => e.kind), ['b', 'c']);
    r = bus.read(bus.dayFiles(root), { cursor: r.cursor });
    assert.deepEqual(r.events, []);
    writeFileSync(d2, '{"v":1,"ts":"2026-12-29T00:00:01Z","kind":"d"}\n'); // a file shorter than its cursor: read again from 0
    r = bus.read(bus.dayFiles(root), { cursor: r.cursor });
    assert.deepEqual(r.events.map((e) => e.kind), ['d']);
  });
});

describe('REQ-2096 concurrency', () => {
  test('red: AC-2096a eight processes append 500 lines each to one file: 4,000 whole lines, none interleaved, no CR', async () => {
    const f = join(tmp('conc'), 'events.jsonl');
    const code = `const b = require(${JSON.stringify(BUS)}); const i = Number(process.argv[1]);
      for (let n = 0; n < 500; n++) b.append(${JSON.stringify(f)}, 'w' + i, { n, pad: 'x'.repeat(300 + ((n * 7919 + i * 131) % 3600)) });`;
    const kids = Array.from({ length: 8 }, (_, i) => spawn(process.execPath, ['-e', code, String(i)], { stdio: 'ignore' }));
    await Promise.all(kids.map((k) => new Promise((res) => k.on('close', res))));
    const raw = read(f);
    assert.equal(raw.includes('\r'), false);
    const ls = raw.split('\n').filter(Boolean);
    assert.equal(ls.length, 4000);
    const seen = new Map();
    for (const l of ls) {
      const e = JSON.parse(l);
      assert.match(e.kind, /^w[0-7]$/);
      assert.equal(e.data.pad.length, 300 + ((e.data.n * 7919 + Number(e.kind[1]) * 131) % 3600));
      seen.set(e.kind, (seen.get(e.kind) || 0) + 1);
    }
    assert.deepEqual([...seen.values()], Array(8).fill(500));
  });

  test('red: AC-2096b a short write is counted dropped and leaves no half line', () => {
    const script = `const fs = require('fs'); const real = fs.writeSync; let once = true;
      fs.writeSync = (fd, buf, off, len) => { if (once) { once = false; return real(fd, buf, off, Math.floor(len / 2)); } return real(fd, buf, off, len); };
      const b = require(${JSON.stringify(BUS)}); const f = process.argv[1] + '/a.jsonl';
      const r1 = b.append(f, 'short', { x: 'y'.repeat(200) }); const r2 = b.append(f, 'whole', {});
      const r = b.read(f);
      process.stdout.write(JSON.stringify({ r1, r2, kinds: r.events.map((e) => e.kind), corrupt: r.corrupt, dropped: b.droppedCount() }));`;
    const r = spawnSync(process.execPath, ['-e', script, tmp('short')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const o = JSON.parse(r.stdout);
    assert.deepEqual([o.r1, o.r2, o.dropped], [false, true, 0]);
    assert.deepEqual(o.kinds, ['bus.dropped', 'whole']);
    assert.equal(o.corrupt, 1, 'the half line is counted, never read as an event');
  });
});
