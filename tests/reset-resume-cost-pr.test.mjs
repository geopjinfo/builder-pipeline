/**
 * REQ-2075, REQ-2079, REQ-2083 — resume at the reset time, one cost line per pull request, the seconds the hand-back
 * checks add (specs/reset-resume-cost-pr.spec.md).
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { lanes, profileText } from './fixtures/orch/rig.mjs';

const require = createRequire(import.meta.url);
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const reset = require('../scripts/lib/reset-resume.cjs');
const ratelimit = require('../scripts/lib/orch-ratelimit.cjs');
const state = require('../scripts/lib/orch-state.cjs');
const accounts = require('../scripts/lib/orch-accounts.cjs');
const profile = require('../scripts/lib/profile.cjs');
const runCost = require('../scripts/lib/run-cost.cjs');
const bite = require('../scripts/lib/bite-check.cjs');

const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = (p) => {
  const d = mkdtempSync(join(tmpdir(), p));
  made.push(d);
  return d;
};
const env = { ...process.env, BUILDER_NO_BASH_CAP: '1' };
const sh = (cwd, cmd, args) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
};
const git = (cwd, ...args) => sh(cwd, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args]);
const write = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const script = (name) => join(PACK, 'scripts', `${name}.mjs`);
const NOW = Date.parse('2026-12-28T10:00:00Z');
const plusMin = (m, from = NOW) => new Date(from + m * 60000).toISOString();
const epoch = (iso) => Math.floor(Date.parse(iso) / 1000);

describe('REQ-2075 — the reset time a seat names', () => {
  test('red: AC-2075a every shape reads to the ISO time; a pass, a past time and a word are null', () => {
    const at = (m) => plusMin(m);
    assert.equal(reset.resetTimeOf({ usage_limit: { resets_at: epoch(at(120)) } }, { now: NOW }), at(120));
    assert.equal(reset.resetTimeOf({ error: { resets_at: '2026-12-28T15:00:00Z' } }, { now: NOW }), '2026-12-28T15:00:00.000Z');
    const windows = { rate_limits: [{ used_percent: 100, resets_at: epoch(at(5)) }, { used_percent: 40, resets_at: epoch(at(1500)) }] };
    assert.equal(reset.resetTimeOf(windows, { now: NOW }), at(5), 'the exhausted window, not the later one');
    assert.equal(reset.resetTimeOf('{"type":"result","is_error":true,"result":"usage limit reached, resets at 15:00 UTC"}', { now: NOW }), '2026-12-28T15:00:00.000Z');
    assert.equal(reset.resetTimeOf('RESULT: FAIL rate limit — resets in 2 hours', { now: NOW }), at(120));
    assert.equal(reset.resetTimeOf(`RESULT: FAIL usage limit\n{"usage_limit":{"resets_at":${epoch(at(90))}}}`, { now: NOW }), at(90));
    assert.equal(reset.resetTimeOf('RESULT: PASS ok', { now: NOW }), null);
    assert.equal(reset.resetTimeOf({ resets_at: epoch(at(-10)) }, { now: NOW }), null, 'a past time never holds');
    assert.equal(reset.resetTimeOf({ resets_at: 'soon' }, { now: NOW }), null);
    assert.equal(reset.resetTimeOf('the service resumes at 9', { now: NOW }), null, 'a time without a limit word is not a hold');
    assert.equal(reset.holdOf({ resets_at: epoch(at(10)) }, { enabled: false, now: NOW }), null, 'the key off reads nothing');
    assert.deepEqual(reset.holdOf({ resets_at: epoch(at(10)) }, { enabled: true, now: NOW }), { kind: 'LIMIT', until: at(10), reason: 'resets_at' });
  });

  test('red: AC-2075d the 429 record takes a future reset time as its until; a past or unreadable one falls back to the back-off', () => {
    const fromReset = ratelimit.on429(null, { now: NOW, resetsAt: plusMin(180) });
    assert.equal(fromReset.until, plusMin(180));
    assert.equal(fromReset.resetsAt, plusMin(180));
    for (const resetsAt of [plusMin(-60), 'soon', null]) {
      const r = ratelimit.on429(null, { now: NOW, resetsAt, jitter: () => 0.5 });
      const wait = Date.parse(r.until) - NOW;
      assert.ok(wait >= 30000 && wait <= 60000, `back-off, got ${wait} ms for ${resetsAt}`);
      assert.equal(r.resetsAt, undefined);
    }
  });

  /** A run with one launched lane on account alpha and a result file; returns the store root and the lane. */
  function heldRun(resultText, opts) {
    const root = join(tmp('kit-reset-'), 'orch');
    state.init(root, 'r1', lanes(1), { preflightMode: 'parallel' });
    state.approve(root, 'r1', 'human');
    state.setLane(root, 'r1', 'l1', { status: 'LAUNCHED', seat: 'alpha', sessionId: 'z' });
    const l = state.load(root, 'r1').lanes.l1;
    mkdirSync(dirname(l.result), { recursive: true });
    writeFileSync(l.result, resultText);
    return { root, r: state.notice(root, 'r1', 'l1', 'finish', opts) };
  }
  const account = (name) => ({ name, worker: 'claude-code', pays: 'subscription', content: 'any', roles: [], budget: { kind: 'percent', soft: null, hard: 85 }, maxTurns: 40, timeoutMinutes: 90, command: 'go {brief}' });
  const runState = () => ({ runId: 'a2', lanes: {}, usage: {}, accounts: [account('alpha'), account('bravo')], seats: ['alpha', 'bravo'], usageStaleMinutes: 30, softLimitPct: 80, approved: true, paused: false, maxLanes: 2, mergeQueue: [], placement: 'on' });

  test('red: AC-2075b a finish notice with a reset time holds the account until it; placement skips it; next says RESET-HOLD; after the time it is placeable', () => {
    const until = plusMin(120);
    const { root, r } = heldRun(`RESULT: FAIL usage limit\n{"usage_limit":{"resets_at":${epoch(until)}}}\n`, { resetResume: true, now: NOW });
    assert.deepEqual(r.hold, { account: 'alpha', until });
    const rec = accounts.load(root).accounts.alpha;
    assert.equal(rec.error.kind, 'LIMIT');
    assert.equal(rec.error.until, until);
    assert.equal(rec.error.reason, 'resets_at');
    const readiness = accounts.load(root).accounts;
    const held = state.placement(runState(), NOW + 60000, 1, {}, { readiness });
    assert.ok(held.notes.includes(`alpha: LIMIT until ${until}`), held.notes.join('\n'));
    assert.notEqual(held.seat, 'alpha');
    const acts = state.nextActions(root, { ...runState(), lanes: {} }, NOW + 60000, { readiness });
    assert.ok(acts.some((a) => a === `RESET-HOLD alpha until ${until} — the seat named its reset time; no lane on it before then`), acts.join('\n'));
    const later = state.placement(runState(), Date.parse(until) + 1000, 0, {}, { readiness });
    assert.equal(later.seat, 'alpha', 'at the reset time plus one second the account is placeable');
    assert.equal(JSON.parse(readFileSync(join(root, 'ratelimit.json'), 'utf8')).until, until, 'the global record waits to the reset too');
    const events = readFileSync(join(root, 'runs', 'r1', 'events.jsonl'), 'utf8');
    assert.match(events, /"type":"lane\.reset-hold".*"account":"alpha"/);
  });

  test('red: AC-2075c the same result with the key off records no hold and the lane is DONE as before', () => {
    const { root, r } = heldRun(`RESULT: PASS ok\n{"usage_limit":{"resets_at":${epoch(plusMin(120))}}}\n`);
    assert.deepEqual(r, { lane: 'l1', status: 'DONE', resultLine: 'RESULT: PASS ok' });
    assert.equal(accounts.load(root).accounts.alpha, undefined);
  });

  test('red: AC-2075e a replay of 20 limit events: 0 retries before the reset time, no account held past the reset plus 60 s', () => {
    const events = read('tests/fixtures/reset-resume/limits.jsonl').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(events.length, 20);
    const root = tmp('kit-replay-');
    let early = 0;
    let overHeld = 0;
    let rl = null;
    for (const e of events) {
      const at = Date.parse(e.at);
      const hold = reset.holdOf(e.text, { enabled: true, now: at });
      assert.ok(hold, `event ${e.n} names a reset time`);
      assert.equal(hold.until, e.resetsAt, `event ${e.n} reads the time the service named`);
      accounts.markError(root, e.account, hold, at);
      rl = ratelimit.on429(rl, { now: at, resetsAt: hold.until });
      // the seat's retry clock: it retries when the record no longer holds the account
      const retryAt = Date.parse(rl.until);
      if (retryAt < Date.parse(e.resetsAt)) early++;
      const rec = accounts.load(root).accounts[e.account];
      if (accounts.errorHolds(rec.error, Date.parse(e.resetsAt) + 60000)) overHeld++;
    }
    assert.equal(early, 0, 'no retry before the reset time');
    assert.equal(overHeld, 0, 'no account held past its reset time plus 60 s');
  });

  test('red: AC-2075f the key is a boolean; FEATURES, GUIDE, the orchestrator skill and the selection rulebook name it', () => {
    const dir = tmp('kit-reset-profile-');
    writeFileSync(join(dir, 'PIPELINE_PROFILE.md'), profileText({ orchestrator: { resetResume: 'yes' } }));
    const bad = profile.load(dir);
    assert.ok(bad.errors.some((e) => e === 'features.orchestrator.resetResume: true or false'), bad.errors.join('\n'));
    writeFileSync(join(dir, 'PIPELINE_PROFILE.md'), profileText({ orchestrator: { resetResume: true } }));
    const good = profile.load(dir);
    assert.deepEqual(good.errors, []);
    assert.equal(good.settings.features.orchestrator.resetResume, true);
    assert.equal(profile.load(tmp('kit-reset-default-')).settings.features.orchestrator.resetResume, false, 'the default is off');
    for (const f of ['FEATURES.md', 'GUIDE.md', 'skills/orchestrator.md', 'skills/references/account-selection.md', 'CHANGELOG.md']) assert.match(read(f), /features\.orchestrator\.resetResume/, f);
  });
});

/** A project with costAccounting on, run logs with a pr field, and a transcript directory with known tokens. */
function costProject() {
  const dir = tmp('kit-cost-pr-');
  const transcripts = join(dir, 'transcripts');
  write(dir, 'PIPELINE_PROFILE.md', '```json pipeline-settings\n{ "schema": 2, "features": { "costAccounting": { "state": "on", "reader": "claude-code" }, "rowReader": { "state": "on" } } }\n```\n');
  const turn = (ts, id, tokens, model = 'claude-opus-5', sidechain = true) => JSON.stringify({ type: 'assistant', timestamp: ts, isSidechain: sidechain, uuid: id, message: { id, model, usage: tokens } });
  // dispatch d1 at 10:00 (in k1), d2 at 13:00 (in k2), d3 at 16:00 (in k3), d4 at 19:00 on an unpriced model (in k4); orchestrator turns at 10:30 and 13:30
  const dispatches = { d1: ['2026-01-05T10:00:00.000Z', 'module-builder', 'claude-opus-5'], d2: ['2026-01-05T13:00:00.000Z', 'module-tester', 'claude-opus-5'], d3: ['2026-01-05T16:00:00.000Z', 'module-builder', 'claude-opus-5'], d4: ['2026-01-05T19:00:00.000Z', 'module-builder', 'mystery-model'] };
  for (const [id, [ts, type, model]] of Object.entries(dispatches)) {
    write(transcripts, `sess-1/subagents/agent-${id}.jsonl`, `${turn(ts, `m-${id}`, { input_tokens: 1_000_000, output_tokens: 100_000 }, model)}\n`);
    write(transcripts, `sess-1/subagents/agent-${id}.meta.json`, JSON.stringify({ agentType: type }));
  }
  write(transcripts, 'sess-1.jsonl', `${turn('2026-01-05T10:30:00.000Z', 'o1', { input_tokens: 2_000_000, output_tokens: 0 }, 'claude-opus-5', false)}\n${turn('2026-01-05T13:30:00.000Z', 'o2', { input_tokens: 2_000_000, output_tokens: 0 }, 'claude-opus-5', false)}\n`);
  const log = (key, events) => write(dir, `.pipeline/${key}/run.jsonl`, `${events.map((e) => JSON.stringify(e)).join('\n')}\n`);
  log('k1', [{ kind: 'run.start', ts: '2026-01-05T09:00:00.000Z', module: 'a', branch: 'feature/a' }, { kind: 'step', ts: '2026-01-05T10:00:00.000Z', id: 's1' }, { kind: 'run.end', ts: '2026-01-05T11:00:00.000Z', verdict: 'MERGE-READY', pr: 12 }]);
  log('k2', [{ kind: 'run.start', ts: '2026-01-05T12:00:00.000Z', module: 'b', pr: '#12' }, { kind: 'step', ts: '2026-01-05T14:00:00.000Z', id: 's1' }]);
  log('k3', [{ kind: 'run.start', ts: '2026-01-05T15:00:00.000Z', module: 'c' }, { kind: 'pr', ts: '2026-01-05T17:00:00.000Z', number: 13 }]);
  log('k4', [{ kind: 'run.start', ts: '2026-01-05T18:00:00.000Z', module: 'd', pr: 'PR 14' }, { kind: 'run.end', ts: '2026-01-05T20:00:00.000Z', pr: 14 }]);
  return { dir, transcripts };
}
// one opus dispatch: 1M input at $5 + 100k output at $25 = $7.50; one orchestrator turn: 2M input = $10.00
const DISPATCH = 7.5;
const TURN = 10;

describe('REQ-2079 — one cost line per pull request', () => {
  test('red: AC-2079a --pr sums the runs whose log carries the number, over each run\'s window; --json lists the runs; an unknown number is unmeasurable', () => {
    const { dir, transcripts } = costProject();
    const r = sh(dir, process.execPath, [script('cost-window'), '--pr', '12', '--transcripts', transcripts]);
    assert.equal(r.status, 0, r.out);
    assert.equal(r.stdout.trim(), `PR #12 · 2 runs (k1, k2) · $${(2 * DISPATCH + 2 * TURN).toFixed(2)}`);
    const j = JSON.parse(sh(dir, process.execPath, [script('cost-window'), '--pr', '12', '--transcripts', transcripts, '--json']).stdout);
    assert.equal(j.pr, 12);
    assert.deepEqual(j.runs.map((x) => [x.key, x.since, x.until, x.cost]), [
      ['k1', '2026-01-05T09:00:00.000Z', '2026-01-05T11:00:00.000Z', DISPATCH + TURN],
      ['k2', '2026-01-05T12:00:00.000Z', '2026-01-05T14:00:00.000Z', DISPATCH + TURN],
    ]);
    assert.equal(j.unmeasurable, null);
    const one = sh(dir, process.execPath, [script('cost-window'), '--pr', '#13', '--transcripts', transcripts]);
    assert.equal(one.stdout.trim(), `PR #13 · 1 run (k3) · $${DISPATCH.toFixed(2)}`);
    const none = sh(dir, process.execPath, [script('cost-window'), '--pr', '99', '--transcripts', transcripts]);
    assert.equal(none.stdout.trim(), 'PR #99 · 0 runs · unmeasurable: no run log carries pr 99');
    assert.equal(sh(dir, process.execPath, [script('cost-window'), '--pr', 'x']).status, 2);
  });

  test('red: AC-2079b a run with an unpriced dispatch makes the line unmeasurable with the priced part named, never a total', () => {
    const { dir, transcripts } = costProject();
    const r = sh(dir, process.execPath, [script('cost-window'), '--pr', '14', '--transcripts', transcripts]);
    assert.equal(r.status, 0, r.out);
    assert.equal(r.stdout.trim(), 'PR #14 · 1 run (k4) · unmeasurable: k4 has 1 unpriced dispatch');
    assert.doesNotMatch(r.stdout, /\$0\.00/);
    write(dir, 'PIPELINE_PROFILE.md', '```json pipeline-settings\n{ "schema": 2, "features": { "costAccounting": { "state": "off" } } }\n```\n');
    const off = sh(dir, process.execPath, [script('cost-window'), '--pr', '12', '--transcripts', transcripts]);
    assert.match(off.stdout, /^PR #12 · 2 runs \(k1, k2\) · unmeasurable: costAccounting: not configured/);
  });

  test('red: AC-2079c ledger-row board appends a Cost column while costAccounting is on; no run log is unmeasurable; off, no column', () => {
    const { dir, transcripts } = costProject();
    cpSync(join(PACK, 'tests', 'fixtures', 'ledger', 'project', 'tasks'), join(dir, 'tasks'), { recursive: true });
    write(dir, '.pipeline/stock-levels/run.jsonl', `${JSON.stringify({ kind: 'run.start', ts: '2026-01-05T09:00:00.000Z' })}\n${JSON.stringify({ kind: 'run.end', ts: '2026-01-05T11:00:00.000Z' })}\n`);
    const r = sh(dir, process.execPath, [script('ledger-row'), 'board', 'stock-levels', 'FIX-2', '--transcripts', transcripts]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.stdout, /^\| # \|.* Cost \|$/m);
    assert.match(r.stdout, new RegExp(`^\\| FIX-2 \\|.* \\$${(DISPATCH + TURN).toFixed(2)} \\|$`, 'm'));
    const other = sh(dir, process.execPath, [script('ledger-row'), 'board', 'restock', 'FIX-1', '--transcripts', transcripts]);
    assert.match(other.stdout, /\| unmeasurable \(no run log for restock\) \|$/m, other.out);
    write(dir, 'PIPELINE_PROFILE.md', '```json pipeline-settings\n{ "schema": 2, "features": { "rowReader": { "state": "on" } } }\n```\n');
    const off = sh(dir, process.execPath, [script('ledger-row'), 'board', 'stock-levels', 'FIX-2']);
    assert.equal(off.status, 0, off.out);
    assert.doesNotMatch(off.stdout, /Cost|unmeasurable/);
  });

  test('prOf reads the number from every spelling and refuses the rest', () => {
    assert.equal(runCost.prOf({ kind: 'run.end', pr: 12 }), 12);
    assert.equal(runCost.prOf({ kind: 'run.start', pr: '#7' }), 7);
    assert.equal(runCost.prOf({ kind: 'run.start', pr: 'PR 8' }), 8);
    assert.equal(runCost.prOf({ kind: 'pr', number: 9 }), 9);
    assert.equal(runCost.prOf({ kind: 'step', number: 9 }), null, 'number on a step is not a pull request');
    assert.equal(runCost.prOf({ kind: 'run.end', pr: 'twelve' }), null);
    assert.equal(runCost.prOf({ kind: 'run.end', pr: 0 }), null);
  });
});

describe('REQ-2083 — the seconds the hand-back checks add', () => {
  const CMD = `${process.execPath} --test {files}`;
  function repo() {
    const root = tmp('kit-time-');
    git(root, 'init', '-q');
    write(root, 'src.mjs', 'export const one = () => 1;\n');
    write(root, 't/base.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('one is one', () => assert.equal(one(), 1));\n");
    write(root, 'package.json', JSON.stringify({ name: 't', type: 'module', scripts: { test: 'node --test t/*.test.mjs' } }));
    git(root, 'add', 'src.mjs', 't/base.test.mjs', 'package.json');
    git(root, 'commit', '-q', '-m', 'base');
    const base = git(root, 'rev-parse', 'HEAD').stdout.trim();
    write(root, 'brief.md', 'Human: none\n\nAdd `two`. Expected: `two()` returns 2.\n');
    write(root, 'src.mjs', 'export const one = () => 1;\nexport const two = () => 2;\n');
    write(root, 't/two.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { two } from '../src.mjs'; test('two is two', () => assert.equal(two(), 2));\n");
    return { root, base };
  }
  const whole = (n) => Number.isInteger(n) && n >= 0;

  test('red: AC-2083a handback-check carries elapsedMs per check and in all, writes it into handback.json and prints TIME: before HANDBACK:; bite-check --json carries elapsedMs', () => {
    const { root, base } = repo();
    const r = sh(root, process.execPath, [script('handback-check'), '--since', base, '--brief', 'brief.md', '--command', CMD, '--run', 'k', '--json']);
    assert.equal(r.status, 0, r.out);
    const j = JSON.parse(r.stdout);
    for (const k of ['bite', 'testEdits', 'track', 'total']) assert.ok(whole(j.elapsedMs[k]), `${k}: ${j.elapsedMs[k]}`);
    assert.ok(j.elapsedMs.total >= Math.max(j.elapsedMs.bite, j.elapsedMs.testEdits, j.elapsedMs.track));
    assert.ok(j.elapsedMs.bite > 0, 'the bite run spawns a test process and takes time');
    const hb = JSON.parse(readFileSync(join(root, '.pipeline', 'k', 'handback.json'), 'utf8'));
    assert.deepEqual(hb.elapsedMs, j.elapsedMs);
    const text = sh(root, process.execPath, [script('handback-check'), '--since', base, '--brief', 'brief.md', '--command', CMD]);
    const lines = text.stdout.trim().split('\n');
    assert.match(lines[lines.length - 2], /^TIME: checks \d+\.\d s \(bite \d+\.\d s, test-edit \d+\.\d s, track \d+\.\d s\)$/);
    assert.match(lines[lines.length - 1], /^HANDBACK: clean$/);
    const b = JSON.parse(sh(root, process.execPath, [script('bite-check'), '--since', base, '--command', CMD, '--json']).stdout);
    assert.ok(whole(b.elapsedMs) && b.elapsedMs > 0, `bite-check elapsedMs ${b.elapsedMs}`);
    assert.ok(whole(bite.check({ root, since: base, command: CMD }).elapsedMs));
  });

  test('red: AC-2083b cost-window --pr sums elapsedMs.total over the runs as checks <s> s; --json has it per run', () => {
    const { dir, transcripts } = costProject();
    write(dir, '.pipeline/k1/handback.json', JSON.stringify({ verdict: 'clean', elapsedMs: { bite: 4000, testEdits: 100, track: 100, total: 4200 } }));
    write(dir, '.pipeline/k2/handback.json', JSON.stringify({ verdict: 'clean', elapsedMs: { bite: 1500, testEdits: 200, track: 100, total: 1800 } }));
    const r = sh(dir, process.execPath, [script('cost-window'), '--pr', '12', '--transcripts', transcripts]);
    assert.equal(r.stdout.trim(), `PR #12 · 2 runs (k1, k2) · $${(2 * DISPATCH + 2 * TURN).toFixed(2)} · checks 6.0 s`);
    const j = JSON.parse(sh(dir, process.execPath, [script('cost-window'), '--pr', '12', '--transcripts', transcripts, '--json']).stdout);
    assert.deepEqual(j.runs.map((x) => x.checksMs), [4200, 1800]);
    assert.equal(j.checksMs, 6000);
    const none = sh(dir, process.execPath, [script('cost-window'), '--pr', '13', '--transcripts', transcripts]);
    assert.doesNotMatch(none.stdout, /checks/, 'no handback.json, no checks figure');
  });
});
