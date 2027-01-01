/**
 * REQ-2047 to REQ-2050 — subscription usage windows from the status line, the `statusline` reader, the composed
 * status-line setting, the record's `resumeAt` and the parked loop runner (specs/accounts-usage-2.spec.md).
 * Measurement: EXPERIMENTS §30.
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { scratchRepo } from './fixtures/orch/rig.mjs';

const require = createRequire(import.meta.url);
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const SCRIPT = join(PACK, 'hooks', 'claude-code', 'usage-snapshot.cjs');
const snap = require('../hooks/claude-code/usage-snapshot.cjs');
const accounts = require('../scripts/lib/accounts.cjs');
const probes = require('../scripts/lib/account-probes.cjs');
const { paths } = require('../scripts/lib/account-paths.cjs');
const wrappers = require('../scripts/lib/account-wrappers.cjs');
const cap = require('../scripts/lib/capacity.cjs');
const profile = require('../scripts/lib/profile.cjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); made.push(d); return d; };

const NOW = '2026-12-21T17:00:00.000Z';
const FIVE_RESET = 1766343600; // 2026-12-21T19:00:00Z
const SEVEN_RESET = 1766750400; // 2026-12-26T12:00:00Z
const statusInput = (over = {}) => ({
  session_id: 'abc', model: { id: 'claude-sonnet-5-5', display_name: 'Sonnet' }, version: '2.1.353', cwd: '/x', workspace: { current_dir: '/x' },
  rate_limits: { five_hour: { used_percentage: 23, resets_at: FIVE_RESET }, seven_day: { used_percentage: 41, resets_at: SEVEN_RESET } },
  prompt_cache: { warm: true, hit_ratio: 0.87, misses: 3, requests: 40 },
  cost: { total_cost_usd: 1.2 },
  ...over,
});
const runScript = (input, args, cwd) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8' });

describe('REQ-2047 — the status-line script writes the windows', () => {
  test('red: AC-2047a both windows: the file, the line, exit 0', () => {
    const dir = tmp('usage-');
    const out = join(dir, 'usage.json');
    const r = runScript(statusInput(), ['--out', out], dir);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^usage 5h 23 % \(resets \d\d:\d\d\) · 7d 41 % · cache 0\.87$/m);
    const j = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(j.kind, 'statusline');
    assert.equal(j.fiveHour.usedPercent, 23);
    assert.equal(j.fiveHour.resetsAt, new Date(FIVE_RESET * 1000).toISOString());
    assert.equal(j.sevenDay.usedPercent, 41);
    assert.equal(j.sevenDay.resetsAt, new Date(SEVEN_RESET * 1000).toISOString());
    assert.equal(j.version, '2.1.353');
    assert.equal(j.model, 'claude-sonnet-5-5');
    assert.ok(Number.isFinite(Date.parse(j.at)));
    assert.deepEqual(j.promptCache, { hitRatio: 0.87, misses: 3, requests: 40 });
    assert.equal(existsSync(`${out}.tmp`), false, 'the temporary file is renamed away');
  });
  test('red: AC-2047b no rate_limits: nothing written, `usage: unmeasured`, exit 0', () => {
    const dir = tmp('usage-');
    const out = join(dir, 'usage.json');
    const { rate_limits, ...rest } = statusInput();
    const r = runScript(rest, ['--out', out], dir);
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim(), 'usage: unmeasured');
    assert.equal(existsSync(out), false);
  });
  test('red: AC-2047c bad JSON, no --out, an unwritable --out: exit 0 and a line that starts `usage:`', () => {
    const dir = tmp('usage-');
    const bad = runScript('{not json', ['--out', join(dir, 'u.json')], dir);
    assert.equal(bad.status, 0);
    assert.match(bad.stdout, /^usage:/);
    const noOut = runScript(statusInput(), [], dir);
    assert.equal(noOut.status, 0);
    assert.match(noOut.stdout, /^usage 5h 23 %/);
    const blocked = runScript(statusInput(), ['--out', join(dir, 'nope', 'deeper', 'u.json')], dir);
    assert.equal(blocked.status, 0);
    assert.match(blocked.stdout, /^usage/);
  });
  test('red: AC-2047d the parser keeps numbers and the two names only; a lone five-hour window is enough', () => {
    const s = snap.parse(statusInput({ rate_limits: { five_hour: { used_percentage: 90, resets_at: FIVE_RESET } } }), NOW);
    assert.equal(s.kind, 'statusline');
    assert.equal(s.at, NOW);
    assert.equal(s.fiveHour.usedPercent, 90);
    assert.equal(s.sevenDay, null);
    assert.equal(s.spendLimit, undefined);
    assert.deepEqual(Object.keys(s).sort(), ['at', 'fiveHour', 'kind', 'model', 'promptCache', 'sevenDay', 'version']);
    assert.equal(snap.parse({ rate_limits: {} }, NOW), null);
    assert.equal(snap.parse(null, NOW), null);
    assert.match(snap.render(s), /^usage 5h 90 % \(resets \d\d:\d\d\)/);
  });
});

const written = (dir, over) => {
  const file = join(dir, 'usage.json');
  writeFileSync(file, JSON.stringify(snap.parse(statusInput(over), NOW)));
  return file;
};

describe('REQ-2048 — the statusline reader', () => {
  test('red: AC-2048a the higher window is the percentage, its reset the until, both windows kept', () => {
    const r = accounts.parseStatuslineSnapshot(snap.parse(statusInput(), NOW), NOW);
    assert.equal(r.percent, 41);
    assert.equal(r.until, new Date(SEVEN_RESET * 1000).toISOString());
    assert.equal(r.source, 'measured');
    assert.equal(r.reader, 'statusline');
    assert.equal(r.at, NOW);
    assert.deepEqual(r.windows, { fiveHour: { percent: 23, until: new Date(FIVE_RESET * 1000).toISOString() }, sevenDay: { percent: 41, until: new Date(SEVEN_RESET * 1000).toISOString() } });
    assert.equal(accounts.parseStatuslineSnapshot({ kind: 'gateway' }, NOW), null);
    assert.equal(accounts.parseStatuslineSnapshot({ kind: 'statusline' }, NOW), null);
  });
  test('red: AC-2048b the file as budget.file reads through snapshotReading, no note', () => {
    const home = tmp('acc-home-');
    const acc = { name: 'alpha', worker: 'claude-code', pays: 'subscription', roles: [], budget: { kind: 'percent', soft: 60, hard: 80, file: written(home) } };
    const got = probes.snapshotReading(acc, paths(home, 'alpha', acc), { now: NOW, fs: require('node:fs') });
    assert.equal(got.note, null);
    assert.equal(got.reading.reader, 'statusline');
    assert.equal(got.reading.percent, 41);
  });
  test('red: AC-2048c with the key on, a Claude Code account with no budget.file reads <dir>/usage.json; off, none', () => {
    const home = tmp('acc-home-');
    const acc = { name: 'alpha', worker: 'claude-code', pays: 'subscription', roles: [] };
    const p = paths(home, 'alpha', acc);
    mkdirSync(p.dir, { recursive: true });
    writeFileSync(p.usageFile, JSON.stringify(snap.parse(statusInput(), NOW)));
    const io = { now: NOW, env: { PATH: '/nonexistent' }, timeoutMs: 500, fs: require('node:fs') };
    const on = probes.usageReadings(acc, p, { ...io, usageWindows: true });
    assert.equal(on.length, 1);
    assert.equal(on[0].reader, 'statusline');
    assert.deepEqual(probes.usageReadings(acc, p, io), []);
    assert.deepEqual(probes.usageReadings({ ...acc, pays: 'api-key' }, p, { ...io, usageWindows: true }), [], 'an API key account reads no usage window');
  });
  test('red: AC-2048d the readiness line names both windows', () => {
    const r = accounts.parseStatuslineSnapshot(snap.parse(statusInput(), NOW), NOW);
    const a = accounts.assess({ name: 'alpha', worker: 'claude-code', pays: 'subscription', roles: [], budget: { kind: 'percent', soft: 60, hard: 80 } }, { auth: { ok: true } }, [r], NOW);
    assert.equal(accounts.renderUsage(a.budget.used), '41 % (measured 17:00) [5h 23 %, 7d 41 %]');
    assert.equal(a.budget.used.until, new Date(SEVEN_RESET * 1000).toISOString());
  });
  test('red: AC-2048e paths() names the usage file beside the key', () => {
    const p = paths('/home/x/.builder-accounts', 'alpha');
    assert.equal(p.usageFile, join(p.dir, 'usage.json'));
  });
});

describe('REQ-2049 — accounts install composes the status line', () => {
  const sub = { worker: 'claude-code', pays: 'subscription', family: 'anthropic' };
  const gw = { worker: 'claude-code', pays: 'gateway', family: 'anthropic', baseUrl: 'http://127.0.0.1:20128' };
  test('red: AC-2049a a subscription account, the key on: statusLine with the script and the usage file, no apiKeyHelper', () => {
    const p = paths('/home/x/.builder-accounts', 'sub', sub);
    const s = wrappers.composeClaudeSettings({ name: 'sub', account: sub, kitRoot: '/kit', paths: p, usageWindows: true });
    assert.equal(s.apiKeyHelper, undefined);
    assert.equal(s.statusLine.type, 'command');
    assert.match(s.statusLine.command, /usage-snapshot\.cjs/);
    assert.ok(s.statusLine.command.includes(p.usageFile), s.statusLine.command);
    assert.ok(s.statusLine.command.includes('--out'));
  });
  test('red: AC-2049b a gateway account, or the key off: no statusLine', () => {
    const p = paths('/home/x/.builder-accounts', 'gw', gw);
    assert.equal(wrappers.composeClaudeSettings({ name: 'gw', account: gw, kitRoot: '/kit', paths: p, usageWindows: true, resolved: { combo: null, aliases: null } }).statusLine, undefined);
    assert.equal(wrappers.composeClaudeSettings({ name: 'sub', account: sub, kitRoot: '/kit', paths: paths('/h', 'sub', sub) }).statusLine, undefined);
    assert.equal(wrappers.composeClaudeSettings({ name: 'sub', account: sub, kitRoot: '/kit', paths: paths('/h', 'sub', sub), usageWindows: false }).statusLine, undefined);
  });
  test('red: AC-2049 the plan carries the setting when the profile turns the key on', () => {
    const home = tmp('acc-home-');
    const settings = profile.merge(profile.DEFAULTS, { features: { accounts: { state: 'on', accounts: { sub } }, usageWindows: { state: 'experimental-on' } } });
    const planned = wrappers.plan({ settings, home, kitRoot: '/kit', policyText: null, osHome: '/home/x', accountPaths: require('../scripts/lib/account-paths.cjs') });
    const file = planned.files.find((f) => f.kind === 'settings' && f.account === 'sub');
    assert.ok(file, 'the settings file is planned');
    assert.match(JSON.parse(file.text).statusLine.command, /usage-snapshot\.cjs/);
    const off = wrappers.plan({ settings: profile.merge(profile.DEFAULTS, { features: { accounts: { state: 'on', accounts: { sub } } } }), home, kitRoot: '/kit', policyText: null, osHome: '/home/x', accountPaths: require('../scripts/lib/account-paths.cjs') });
    assert.equal(JSON.parse(off.files.find((f) => f.kind === 'settings').text).statusLine, undefined);
  });
  test('red: AC-2049c the adapter doc and the GUIDE name the status line, usage.json and interactive sessions', () => {
    for (const doc of [read('adapters/claude-code.md'), read('GUIDE.md')]) {
      assert.match(doc, /usage-snapshot\.cjs/);
      assert.match(doc, /usage\.json/);
      assert.match(doc, /interactive session/);
    }
  });
});

describe('REQ-2050 — resumeAt in the account cap, the record and the parked runner', () => {
  const T1 = '2026-12-21T19:00:00.000Z';
  const T2 = '2026-12-22T09:00:00.000Z';
  const at = Date.parse(NOW);
  const readiness = {
    a: { state: 'ready', usage: { pct: 85, until: T1, source: 'measured', at: NOW } },
    b: { state: 'ready', error: { kind: 'LIMIT', until: T2, at: NOW } },
  };
  test('red: AC-2050a the key on: 0 lanes, resumeAt is the earliest until, the line names it', () => {
    const r = cap.accountCap({ on: true, accounts: { a: {}, b: {} }, readiness, softLimitPct: 80, at, usageWindows: true });
    assert.equal(r.lanes, 0);
    assert.equal(r.resumeAt, T1);
    assert.match(r.line, /resumes at 19:00/);
  });
  test('red: AC-2050b the key off: resumeAt null, the line as before', () => {
    const r = cap.accountCap({ on: true, accounts: { a: {}, b: {} }, readiness, softLimitPct: 80, at });
    assert.equal(r.lanes, 0);
    assert.equal(r.resumeAt, null);
    assert.doesNotMatch(r.line, /resumes at/);
  });
  test('red: AC-2050a a free account means no resume time: nothing is held', () => {
    const r = cap.accountCap({ on: true, accounts: { a: {}, b: {}, c: {} }, readiness: { ...readiness, c: { state: 'ready' } }, softLimitPct: 80, at, usageWindows: true });
    assert.equal(r.lanes, 1);
    assert.equal(r.resumeAt, T1, 'the held accounts still name when they return');
  });
  test('red: AC-2050c govern carries resumeAt into the record; RECORD_FIELDS has it', () => {
    assert.ok(cap.RECORD_FIELDS.includes('resumeAt'));
    const host = { memory: { source: 'measured', freeMb: 16000, totalMb: 32000 }, cores: { source: 'measured', value: 8 }, load: { source: 'measured', value: 1 }, disk: { source: 'measured', freeMb: 50000 } };
    const g = cap.govern(host, { perLaneMb: 1500 }, 4, null, { at, accounts: { on: true, accounts: { a: {}, b: {} }, readiness, softLimitPct: 80, usageWindows: true } });
    assert.equal(g.lanes, 0);
    assert.equal(g.binding, 'accounts');
    assert.equal(g.resumeAt, T1);
    const off = cap.govern(host, { perLaneMb: 1500 }, 4, null, { at, accounts: { on: true, accounts: { a: {}, b: {} }, readiness, softLimitPct: 80 } });
    assert.equal(off.resumeAt, null);
  });
  test('red: AC-2050c tick writes resumeAt into capacity.json from the profile key', () => {
    const root = tmp('cap-');
    const settings = profile.merge(profile.DEFAULTS, { features: { capacity: { state: 'on', perLaneMb: 1500 }, accounts: { state: 'on', accounts: { a: { worker: 'claude-code', pays: 'subscription' }, b: { worker: 'claude-code', pays: 'subscription' } } }, usageWindows: { state: 'experimental-on' } } });
    const io = { os: { totalmem: () => 32e9, freemem: () => 16e9, cpus: () => Array(8).fill({}), loadavg: () => [1, 1, 1] }, platform: 'linux', statfs: () => ({ bavail: 10000000, bsize: 4096 }), env: {}, now: at, readiness, ratelimit: null };
    const rec = cap.tick(root, settings, io);
    assert.equal(rec.resumeAt, T1);
    assert.equal(JSON.parse(readFileSync(join(root, 'capacity.json'), 'utf8')).resumeAt, T1);
    const plain = cap.tick(tmp('cap-'), profile.merge(settings, { features: { usageWindows: { state: 'experimental-off' } } }), io);
    assert.equal(plain.resumeAt, null);
  });
  test('red: AC-2050e the key, the template, FEATURES and the GUIDE', () => {
    const f = profile.FEATURES.usageWindows;
    assert.equal(f.defaults.state, 'experimental-off');
    assert.equal(f.defaults.resumeHoldMaxMinutes, 300);
    assert.equal(f.experiment, '§30');
    assert.match(read('PIPELINE_PROFILE.template.md'), /"usageWindows":\s*\{ "state": "experimental-off", "resumeHoldMaxMinutes": 300 \}/);
    assert.match(read('FEATURES.md'), /`usageWindows`/);
    const guide = read('GUIDE.md');
    assert.doesNotMatch(guide, /It lowers only\. It never raises a cap/);
    assert.match(guide, /raise[sd]? (it )?by one lane|rise applies by one lane/i);
    assert.match(guide, /resumeAt/);
    assert.match(guide, /never signals a process/);
    const md = read('EXPERIMENTS.md');
    const i = md.indexOf('## 30. ');
    assert.ok(i !== -1, 'no §30');
    assert.match(md.slice(i), /usageWindows/);
    assert.match(md.slice(i), /\*\*Decision \(\d{4}-\d{2}-\d{2}\)\.\*\* not yet measured/);
    // the entry shipped in 2.2.0: read from [Unreleased] through that release
    const unreleased = read('CHANGELOG.md');
    assert.match(unreleased.slice(unreleased.indexOf('## [Unreleased]'), unreleased.indexOf('\n## [2.1.0]')), /accounts-usage-2\.spec\.md/);
  });
});

/* -------------------------------------------------------------------------------- the parked runner (AC-2050d) ---- */

const STUB = join(PACK, 'tests', 'fixtures', 'loop', 'stub-loop-worker.cjs');
const GATE = join(PACK, 'tests', 'fixtures', 'loop', 'gate.cjs');
const BOARD_LOOP = join(PACK, 'scripts', 'board-loop.mjs');
const q = (s) => (/[\s"]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);
const boardText = (rows) => `# demo — build board

_Started: 2026-11-17 · Track: LITE · Brief: solve each row · Plan: .pipeline/demo/plan.md · State: .pipeline/demo/state.md_

<!-- phase:status start -->
| Phase | Seat | Status | Artifact | Verdict |
|---|---|---|---|---|
| P2 Code | module-builder | IN-PROGRESS | — | — |
<!-- phase:status end -->

## P2 — Code

| # | Task | Cites | Status | Test-seed / evidence | Notes |
|---|------|-------|--------|----------------------|-------|
${rows.map((r, i) => `| T${i + 1} | solve ${r} | REQ-${i + 1} | PLANNED | ${r}.txt | |`).join('\n')}
`;
function loopRig(extraFeatures) {
  const block = {
    schema: 2,
    commands: { tier: null, tiers: [], affected: null, typecheck: null },
    models: { strong: 's', mid: 'm', orchestrator: null },
    features: {
      bashCap: { state: 'off', limitBytes: 4096 },
      accounts: { state: 'on', accounts: { alpha: { worker: 'claude-code', pays: 'subscription' } } },
      boardLoop: { state: 'experimental-on', promptFile: 'LOOP_PROMPT.md', gate: `${q(process.execPath)} gate.cjs {row}`, maxPasses: 3, passTimeoutMinutes: 1, maxTurnsPerPass: 20, stallMinutes: 1 },
      ...extraFeatures,
    },
  };
  const { dir, repo } = scratchRepo({ profile: `# P\n\n\`\`\`json pipeline-settings\n${JSON.stringify(block, null, 2)}\n\`\`\`\n`, files: { 'tasks/demo.md': boardText(['r1']), 'gate.cjs': readFileSync(GATE, 'utf8'), 'rows.txt': 'T1 r1\n', 'LOOP_PROMPT.md': 'You solve one board row.\n', 'tests/keep.txt': 'test root\n' } });
  const scriptFile = join(dir, 'script.json');
  writeFileSync(scriptFile, JSON.stringify({ passes: [{ writes: [{ path: 'r1.txt', text: 'ok\n' }] }] }));
  mkdirSync(join(dir, 'home', 'accounts', 'alpha'), { recursive: true });
  const env = { ...process.env, BUILDER_NO_BASH_CAP: '1', BUILDER_ACCOUNTS_HOME: join(dir, 'home'), BUILDER_LOOP_WORKER_BIN: STUB, BUILDER_LOOP_STUB_SCRIPT: scriptFile, BUILDER_LOOP_STUB_COUNTER: join(dir, 'counter'), BUILDER_LOOP_STUB_INPUTS: join(dir, 'inputs') };
  const run = (extra) => {
    const r = spawnSync(process.execPath, [BOARD_LOOP, 'alpha', 'tasks/demo.md'], { cwd: repo, encoding: 'utf8', env: { ...env, ...extra }, timeout: 120000 });
    return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
  };
  // the same run, with the output watched as it arrives: onOutput(text so far) runs on every chunk
  const runAsync = (extra, onOutput) => new Promise((resolve) => {
    const child = spawn(process.execPath, [BOARD_LOOP, 'alpha', 'tasks/demo.md'], { cwd: repo, env: { ...env, ...extra } });
    let out = '';
    const timer = setTimeout(() => child.kill(), 120000);
    const take = (chunk) => { out += chunk; onOutput(out); };
    child.stdout.setEncoding('utf8').on('data', take);
    child.stderr.setEncoding('utf8').on('data', take);
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, out }); });
  });
  const log = () => (existsSync(join(repo, '.pipeline', 'loop', 'demo.jsonl')) ? readFileSync(join(repo, '.pipeline', 'loop', 'demo.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  return { dir, repo, run, runAsync, log };
}
const record = (root, lanes, resumeAt) => {
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'capacity.json'), JSON.stringify({ lanes, plannedMax: 2, binding: 'accounts', heldBinding: 'accounts', caps: {}, reasons: [], at: new Date().toISOString(), ttlSeconds: 600, tick: 1, resumeAt }));
};
// raise the record to one lane, through a rename so the runner never reads a half-written file; Windows refuses the
// rename while the runner holds the file open, so it is retried
const raise = (root) => {
  const p = join(root, 'capacity.json');
  const j = JSON.parse(readFileSync(p, 'utf8'));
  j.lanes = 1;
  j.at = new Date().toISOString();
  writeFileSync(`${p}.tmp`, JSON.stringify(j));
  for (let i = 0; i < 50; i++) {
    try { renameSync(`${p}.tmp`, p); return; } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); }
  }
  renameSync(`${p}.tmp`, p);
};

describe('REQ-2050 — the loop runner parks until resumeAt', () => {
  const features = (windows) => ({ capacity: { state: 'on', perLaneMb: 1500, intervalSeconds: 1, holdMaxMinutes: 1 }, ...(windows ? { usageWindows: { state: 'experimental-on', resumeHoldMaxMinutes: 300 } } : {}) });
  test('red: AC-2050d past holdMaxMinutes with a resumeAt ahead and the key on: the runner keeps holding, the raised record lets the pass run, the hold row carries resumeAt', async () => {
    const r = loopRig(features(true));
    const root = join(r.dir, 'orch');
    // a minute ahead: a slow start (a loaded Windows runner) must not carry the first read past resumeAt
    const resumeAt = new Date(Date.now() + 60000).toISOString();
    record(root, 0, resumeAt);
    // the record is raised once the runner says it is parked, not after a fixed delay: a delay shorter than the
    // runner's start let the first read see one lane, and the pass ran with no hold at all
    let raised = false;
    const out = await r.runAsync({ BUILDER_ORCH_DIR: root, BUILDER_LOOP_STUB_CAPACITY_POLL_MS: '100', BUILDER_LOOP_STUB_HOLD_START_MS: String(Date.now() - 61000) }, (text) => {
      if (!raised && /parked until/.test(text)) { raised = true; raise(root); }
    });
    assert.equal(out.status, 0, out.out);
    assert.match(out.out, /accounts.*parked until/);
    const holds = r.log().filter((e) => e.kind === 'capacity.hold');
    assert.equal(holds.length, 1);
    assert.equal(holds[0].ended, 'pass');
    assert.equal(holds[0].resumeAt, resumeAt);
  });
  test('red: AC-2050d the same record with the key off: holdMaxMinutes rules and the stop is capacity', () => {
    const r = loopRig(features(false));
    const root = join(r.dir, 'orch');
    record(root, 0, new Date(Date.now() + 600000).toISOString());
    const out = r.run({ BUILDER_ORCH_DIR: root, BUILDER_LOOP_STUB_CAPACITY_POLL_MS: '100', BUILDER_LOOP_STUB_HOLD_START_MS: String(Date.now() - 61000) });
    assert.equal(out.status, 10, out.out);
    assert.match(out.out, /^STOP capacity/m);
  });
  test('red: AC-2050d a resumeAt past resumeHoldMaxMinutes: the stop is capacity and names the resume time', () => {
    const r = loopRig(features(true));
    const root = join(r.dir, 'orch');
    const resumeAt = new Date(Date.now() + 600000).toISOString();
    record(root, 0, resumeAt);
    const out = r.run({ BUILDER_ORCH_DIR: root, BUILDER_LOOP_STUB_CAPACITY_POLL_MS: '100', BUILDER_LOOP_STUB_HOLD_START_MS: String(Date.now() - 301 * 60000) });
    assert.equal(out.status, 10, out.out);
    assert.match(out.out, /^STOP capacity/m);
    const holds = r.log().filter((e) => e.kind === 'capacity.hold');
    assert.equal(holds[0].ended, 'stop');
    assert.equal(holds[0].resumeAt, resumeAt);
  });
});
