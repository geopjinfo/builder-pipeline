/**
 * The event channel, PR 2 (specs/event-channel.spec.md REQ-2092, REQ-2095, REQ-2099; AM-40): the hooks write the
 * seat events, a seat cannot write a log, the reporter alerts on a lock fault, `orch why` tells one lane's story.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { lanes, orch, profileText, tmp, PACK } from './fixtures/orch/rig.mjs';

const require = createRequire(import.meta.url);
const profile = require(join(PACK, 'scripts', 'lib', 'profile.cjs'));
const guard = require(join(PACK, 'hooks', 'claude-code', 'foreground-guard.cjs'));
const gate = require(join(PACK, 'hooks', 'claude-code', 'handback-gate.cjs'));
const fence = require(join(PACK, 'hooks', 'protected-paths.cjs'));
const report = require(join(PACK, 'scripts', 'lib', 'report.cjs'));
const bus = require(join(PACK, 'scripts', 'lib', 'event-bus.cjs'));

const withFeatures = (features, paths = {}) => profile.merge(profile.DEFAULTS, { features, paths });
const lines = (f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const write = (dir, rel, text) => {
  mkdirSync(join(dir, ...rel.split('/').slice(0, -1)), { recursive: true });
  writeFileSync(join(dir, ...rel.split('/')), text);
};
const ON = { eventBus: { state: 'experimental-on' }, foregroundGuard: { state: 'experimental-on' }, handbackGate: { state: 'experimental-on' } };
const OFF = { eventBus: { state: 'experimental-off' }, foregroundGuard: { state: 'experimental-on' }, handbackGate: { state: 'experimental-on' } };
const FULL = ['files changed: 2 (unplanned: 0)', '  src/a.ts, test/a.test.ts', 'bite-check: BITE: 1 test file(s) fail at abc123', 'tests: unit 214/214 PASS'].join('\n');

describe('REQ-2092 the hooks write the seat events; a seat writes no log', () => {
  test('red: AC-2092a a builder dispatch with a brief: one seat.dispatch in the run folder, the verdict unchanged; off writes nothing; a denied dispatch writes nothing', () => {
    const root = tmp('seat-a');
    write(root, '.pipeline/k1/brief.md', '# brief\n');
    const prompt = 'MODULE: k1\nTRACK: ADDITIVE\nBRIEF-PATH: .pipeline/k1/brief.md\n';
    const input = { tool_name: 'Task', tool_input: { subagent_type: 'module-builder', prompt } };
    const on = withFeatures(ON);
    const d = guard.decide(input, on, { root });
    assert.deepEqual(d, { block: false, update: { ...input.tool_input, run_in_background: false } });
    const ev = lines(join(root, '.pipeline', 'k1', 'events.jsonl'));
    assert.equal(ev.length, 1);
    assert.equal(ev[0].v, 1);
    assert.equal(ev[0].kind, 'seat.dispatch');
    assert.equal(ev[0].run, 'k1');
    assert.equal(ev[0].by.proc, 'foreground-guard');
    assert.deepEqual(ev[0].data, { seat: 'module-builder', track: 'ADDITIVE', brief: '.pipeline/k1/brief.md', tool: 'Task' });
    // denied: the same input in the background writes no line
    assert.equal(guard.decide({ ...input, tool_input: { ...input.tool_input, run_in_background: true } }, on, { root }).block, true);
    assert.equal(lines(join(root, '.pipeline', 'k1', 'events.jsonl')).length, 1);
    // off, or seatEvents false: nothing
    const root2 = tmp('seat-a-off');
    write(root2, '.pipeline/k1/brief.md', '# brief\n');
    guard.decide(input, withFeatures(OFF), { root: root2 });
    guard.decide(input, withFeatures({ ...ON, eventBus: { state: 'experimental-on', seatEvents: false } }), { root: root2 });
    assert.throws(() => readFileSync(join(root2, '.pipeline', 'k1', 'events.jsonl')));
    // a timer call is not a dispatch: no line, verdict as before
    assert.equal(guard.decide({ tool_name: 'ScheduleWakeup', tool_input: {} }, on, { root }).block, true);
    assert.equal(lines(join(root, '.pipeline', 'k1', 'events.jsonl')).length, 1);
  });

  test('red: AC-2092b a SubagentStop: one seat.return with the verdict, the missing count and elapsedMs from the dispatch line; the gate exit unchanged', () => {
    const root = tmp('seat-b');
    write(root, '.pipeline/k2/brief.md', '# brief\n');
    const on = withFeatures(ON);
    const t0 = Date.now() - 90_000;
    const f = join(root, '.pipeline', 'k2', 'events.jsonl');
    writeFileSync(f, `${JSON.stringify({ v: 1, ts: new Date(t0).toISOString(), kind: 'seat.dispatch', by: { proc: 'foreground-guard', pid: 1 }, run: 'k2', id: '1-a', data: { seat: 'module-builder' } })}\n`);
    const blocked = gate.decide({ hook_event_name: 'SubagentStop', agent_type: 'module-builder', last_assistant_message: 'done.' }, on, { root, now: t0 + 90_000 });
    assert.equal(blocked.block, true);
    assert.deepEqual(Object.keys(blocked).sort(), ['block', 'reason']);
    const passed = gate.decide({ hook_event_name: 'SubagentStop', agent_type: 'module-builder', last_assistant_message: FULL }, on, { root, now: t0 + 95_000 });
    assert.deepEqual(passed, { block: false });
    const other = gate.decide({ hook_event_name: 'SubagentStop', agent_type: 'module-tester', last_assistant_message: 'x' }, on, { root, now: t0 + 96_000 });
    assert.deepEqual(other, { block: false });
    const ev = lines(f).slice(1);
    assert.deepEqual(ev.map((e) => [e.kind, e.data.seat, e.data.verdict, e.data.missing, e.data.elapsedMs]), [
      ['seat.return', 'module-builder', 'block', 3, 90_000],
      ['seat.return', 'module-builder', 'pass', 0, 95_000],
      ['seat.return', 'module-tester', 'pass', 0, null],
    ]);
    assert.ok(ev.every((e) => e.by.proc === 'handback-gate' && e.run === 'k2'));
    // off: the verdict alone
    const root2 = tmp('seat-b-off');
    write(root2, '.pipeline/k2/brief.md', '# brief\n');
    gate.decide({ agent_type: 'module-builder', last_assistant_message: FULL }, withFeatures(OFF), { root: root2 });
    assert.throws(() => readFileSync(join(root2, '.pipeline', 'k2', 'events.jsonl')));
  });

  test('red: AC-2092c with the key on, a seat may not write a *.jsonl under the runs folder by a file tool or a shell redirection; other files, the orchestrator and the key off are not touched', () => {
    const ctx = { prefixes: [], projectDir: '/r', seatLogs: { runs: '.pipeline' } };
    const seat = (tool_name, tool_input, agent_type = 'module-tester') => fence.decide({ agent_type, tool_name, tool_input }, ctx);
    for (const p of ['/r/.pipeline/x/run.jsonl', '.pipeline/x/events.jsonl', '/r/.pipeline/orchestrator/events/2026-12-29.jsonl', 'C:\\r\\.pipeline\\x\\run.jsonl']) {
      const d = seat('Write', { file_path: p });
      assert.equal(d.block, true, p);
      assert.match(d.reason, /REQ-2092/);
      assert.match(d.reason, /module-tester/);
    }
    assert.equal(seat('Edit', { file_path: '/r/.pipeline/x/run.jsonl' }).block, true);
    assert.equal(seat('Bash', { command: 'echo \'{"kind":"x"}\' >> .pipeline/x/run.jsonl' }).block, true);
    assert.equal(seat('Bash', { command: 'tee -a /r/.pipeline/orchestrator/events/2026-12-29.jsonl < in' }).block, true);
    // not a log, not a seat, the key off
    assert.deepEqual(seat('Write', { file_path: '/r/.pipeline/x/handback.json' }), { block: false });
    assert.deepEqual(seat('Write', { file_path: '/r/src/a.jsonl' }), { block: false });
    assert.deepEqual(seat('Bash', { command: 'cat .pipeline/x/run.jsonl' }), { block: false });
    assert.deepEqual(fence.decide({ tool_name: 'Write', tool_input: { file_path: '/r/.pipeline/x/run.jsonl' } }, ctx), { block: false });
    assert.deepEqual(fence.decide({ agent_type: 'module-tester', tool_name: 'Write', tool_input: { file_path: '/r/.pipeline/x/run.jsonl' } }, { ...ctx, seatLogs: null }), { block: false });
    // the rule comes from the profile: the key on with paths.runs; off, or no key, is null
    const dir = tmp('seat-c');
    writeFileSync(join(dir, 'PIPELINE_PROFILE.md'), '# p\n\n```json pipeline-settings\n{ "schema": 2, "paths": { "runs": "work/runs" }, "features": { "eventBus": { "state": "experimental-on" } } }\n```\n');
    assert.deepEqual(fence.profileSeatLogs(dir), { runs: 'work/runs' });
    writeFileSync(join(dir, 'PIPELINE_PROFILE.md'), '# p\n\n```json pipeline-settings\n{ "schema": 2, "features": { "eventBus": { "state": "experimental-off" } } }\n```\n');
    assert.equal(fence.profileSeatLogs(dir), null);
    assert.equal(fence.profileSeatLogs(tmp('seat-c-none')), null);
  });
});

describe('REQ-2095 the reporter alerts on a lock fault', () => {
  const NOW = Date.parse('2026-12-29T10:00:00.000Z');
  test('red: AC-2095b alertOn lock and a lock.takeover line in the day file sends one alert naming the lock and the pid; a repeated poll sends nothing; lock.wait is not an alert', async () => {
    const dir = tmp('alert');
    const root = join(dir, '.pipeline', 'orchestrator');
    mkdirSync(join(root, 'runs', 'r1'), { recursive: true });
    mkdirSync(join(root, 'events'), { recursive: true });
    writeFileSync(join(root, 'runs', 'r1', 'state.json'), JSON.stringify({ runId: 'r1', target: 'dev', approved: true, paused: false, lanes: { l1: { status: 'LAUNCHED', seat: 'secondary', rows: ['T1'], timings: {} } }, mergeQueue: [], rows: [], seats: ['secondary'], limits: {}, usage: {} }));
    const settings = { paths: { boards: 'tasks', runs: '.pipeline', registry: 'DEFERRED_TASKS.md', decisions: 'DECISIONS.md', logs: 'logs' }, features: { reporter: { state: 'on', channels: [{ kind: 'stdout' }], intervalMinutes: 30, onlyOnChange: true, heartbeatEvery: 3, alertOn: ['lock'], alertPollSeconds: 30, maxBytes: 3500, timeoutMs: 10000, reportsDir: '.pipeline/reports' }, costAccounting: { state: 'off' } } };
    const sent = [];
    const io = (over = {}) => ({ cwd: dir, root, settings, env: { HOME: dir }, channels: [{ kind: 'stub', send: async (p) => { sent.push(p); return { ok: true }; } }], now: NOW, ...over });
    const day = join(root, 'events', '2026-12-29.jsonl');
    writeFileSync(day, `${JSON.stringify({ v: 1, ts: '2026-12-29T09:00:00.000Z', kind: 'lock.release', by: { proc: 'orch', pid: 1 }, id: '1-a', data: { lock: 'merge.lock', heldMs: 1200 } })}\n`);
    const first = await report.alertPoll(io());
    assert.equal(first.sent, 0, 'the first poll only records where it starts');
    writeFileSync(day, `${readFileSync(day, 'utf8')}${JSON.stringify({ v: 1, ts: '2026-12-29T09:59:00.000Z', kind: 'lock.wait', by: { proc: 'orch', pid: 2 }, id: '2-a', data: { lock: 'merge.lock', heldBy: 1, pidAlive: true } })}\n${JSON.stringify({ v: 1, ts: '2026-12-29T09:59:30.000Z', kind: 'lock.takeover', by: { proc: 'orch', pid: 2 }, run: 'r1', cmd: 'merge', id: '2-b', data: { lock: 'merge.lock', fromPid: 1, pidAlive: false, ageMs: 70000 } })}\n`);
    const second = await report.alertPoll(io({ now: NOW + 60000 }));
    assert.equal(second.sent, 1);
    assert.equal(sent.length, 1);
    assert.match(sent[0].text, /^alert lock: lock\.takeover merge\.lock pid 1 \(dead\) run r1 by merge \(2026-12-29T09:59:30\.000Z\)/);
    const third = await report.alertPoll(io({ now: NOW + 120000 }));
    assert.equal(third.sent, 0);
    assert.equal(sent.length, 1);
    assert.equal(report.alertKind({ v: 1, kind: 'lock.busy' }), 'lock');
    assert.equal(report.alertKind({ v: 1, kind: 'lock.wait' }), null);
    assert.equal(report.alertKind({ v: 1, kind: 'claim.refused' }), null);
    assert.ok(report.ALERTS.includes('lock'));
    assert.deepEqual(report.validateReporter({ features: { reporter: { state: 'on', channels: [{ kind: 'stdout' }], alertOn: ['lock'] } } }), []);
  });
});

describe('REQ-2099 orch why', () => {
  function project(features = {}) {
    const dir = tmp('why');
    writeFileSync(join(dir, 'PIPELINE_PROFILE.md'), profileText({ orchestrator: { target: 'dev' }, extraFeatures: features }));
    return { dir, root: join(dir, 'orch') };
  }
  test('red: AC-2099a one lane: its state, claims, locks and the lines about it from both logs; --json carries the same; an unknown lane exits 2', () => {
    const { dir, root } = project({ eventBus: { state: 'experimental-on' } });
    const lanesFile = join(dir, 'lanes.json');
    writeFileSync(lanesFile, JSON.stringify(lanes(2)));
    const init = orch(dir, root, ['init', 'r1', '--lanes', lanesFile, '--mode', 'parallel', '--repo', dir]);
    assert.equal(init.status, 0, init.out);
    const claims = require(join(PACK, 'scripts', 'lib', 'orch-claims.cjs'));
    const state = require(join(PACK, 'scripts', 'lib', 'orch-state.cjs'));
    claims.claim(root, { runId: 'r1', lane: 'l1', owned: ['f1.ts'] });
    claims.claim(root, { runId: 'r1', lane: 'l2', owned: ['f2.ts'] });
    state.setLane(root, 'r1', 'l1', { status: 'STALLED', stallReason: 'session blocked' });
    bus.append(join(root, 'events', `${new Date().toISOString().slice(0, 10)}.jsonl`), 'claim.acquire', { owned: 1, hot: 0 }, { ctx: { run: 'r1', lane: 'l1', cmd: 'claim' } });
    bus.append(join(root, 'events', `${new Date().toISOString().slice(0, 10)}.jsonl`), 'claim.acquire', { owned: 1, hot: 0 }, { ctx: { run: 'r1', lane: 'l2', cmd: 'claim' } });
    const r = orch(dir, root, ['why', 'r1', 'l1']);
    assert.equal(r.status, 0, r.out);
    assert.match(r.stdout, /^r1\/l1  STALLED — session blocked  seat /m);
    assert.match(r.stdout, /^claims: f1\.ts$/m);
    assert.match(r.stdout, /^run events \(\d+\):/m);
    assert.match(r.stdout, /lane\.set.*STALLED/);
    assert.match(r.stdout, /^store events \(1\):/m, r.stdout);
    assert.doesNotMatch(r.stdout, /f2\.ts/);
    const j = JSON.parse(orch(dir, root, ['why', 'r1', 'l1', '--json']).stdout);
    assert.equal(j.status, 'STALLED');
    assert.deepEqual(j.claims.map((c) => c.pattern), ['f1.ts']);
    assert.equal(j.storeEvents.length, 1);
    assert.equal(j.storeEvents[0].lane, 'l1');
    assert.equal(orch(dir, root, ['why', 'r1', 'nope']).status, 2);
  });
});
