/**
 * REQ-2056 to REQ-2061 — the second smart round, read from fourth-01 (specs/pipeline-smart-2.spec.md): the sizer's
 * FIX and module-name readings, the test-edit check, the FIX playbook, the WEAK refusal, the report gate and the
 * header rule in the texts. Measurement: EXPERIMENTS §31.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const sizer = require('../scripts/lib/size-task.cjs');
const edits = require('../scripts/lib/test-edit-check.cjs');
const gate = require('../hooks/claude-code/handback-gate.cjs');
const report = require('../hooks/claude-code/report-gate.cjs');
const profile = require('../scripts/lib/profile.cjs');
const toolGroups = require('../scripts/lib/tool-groups.cjs');
const prefix = require('../scripts/lib/prefix-check.cjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = (p) => {
  const d = mkdtempSync(join(tmpdir(), p));
  made.push(d);
  return d;
};
const env = { ...process.env, BUILDER_NO_BASH_CAP: '1' };
const sh = (cwd, cmd, args, input) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env, input });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
};
const git = (cwd, args) => sh(cwd, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
const sizeTask = (cwd, args) => sh(cwd, process.execPath, [join(PACK, 'scripts', 'size-task.mjs'), ...args]);
const editCheck = (cwd, args) => sh(cwd, process.execPath, [join(PACK, 'scripts', 'test-edit-check.mjs'), ...args]);
const withFeatures = (features) => ({ paths: { runs: '.pipeline' }, features });

const ROUTER = read('skills/smart/build-module-pipeline.md');
const FULL = read('skills/build-module-pipeline.md');
const FIX = read('skills/references/track-fix.md');
const SMALL = read('skills/references/track-small.md');
const MEDIUM = read('skills/references/track-medium.md');

/** A repository shaped like the ledger bed: src/modules/<name>, src/<layer>, a test folder. */
function repo() {
  const root = tmp('kit-smart2-repo-');
  for (const d of ['src/modules/accounts', 'src/modules/recurring-rules', 'src/modules/webhooks', 'src/core', 'src/api', 'src/report', 'test/modules', 'test/core', 'node_modules/x']) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, 'src/modules/accounts/service.ts'), 'export const a = 1;\n');
  writeFileSync(join(root, 'src/core/db.ts'), 'export const db = 1;\n');
  writeFileSync(join(root, 'test/core/core.test.ts'), 'test("a", () => {});\ntest("b", () => {});\n');
  writeFileSync(join(root, 'test/modules/accounts.test.ts'), 'test("c", () => {});\n');
  return root;
}

const FINDINGS = [
  'An external review returned four findings. Each one was reproduced against a running instance. Close all four so that the expected behaviour below holds.',
  '**Finding 1: a read-only key can change data.** A viewer renamed a category. Expected: a viewer is refused with 403.',
  '**Finding 2: the secret leaks.** The webhook entity carries its secret. Expected: no reply carries it.',
  '**Finding 3: no rate limit.** Expected: the limiter counts failed auth.',
  '**Finding 4: an undocumented route.** Expected: the OpenAPI document lists it.',
].join('\n\n');

describe('REQ-2056 — size-task reads a finding list as FIX and counts the modules the brief names', () => {
  test('red: AC-2056a two or more enumerated findings with their expected behaviour are FIX, exit 4, the FIX playbook', () => {
    const r = sizeTask(PACK, ['--text', FINDINGS, '--no-repo']);
    assert.equal(r.status, 4, r.out);
    assert.match(r.stdout, /^SIZE: FIX — 4 enumerated findings, each with its expected behaviour or a reproduction: the list is the plan, no planner$/m);
    assert.match(r.stdout, /^load: references\/track-fix\.md$/m);
    assert.equal(sizer.size('**Incident 1: a killed worker.** Expected: the job is retried.\n**Incident 2: lost events.** Expected: retried five times.').track, 'FIX');
    assert.equal(sizer.size('1. **Rent lands on the wrong day.** Finance expects the last day.\n2. **Totals drift.** Each report comes from a real run.').track, 'FIX');
    assert.equal(sizer.size('**Part 1: the API document.** Twenty operations are missing. Expected: every operation appears.\n**Part 2: the client.** Expected: every operation has a method.').track, 'FIX');
  });
  test('red: AC-2056b one finding, or findings with no expected behaviour, are not a verified list', () => {
    assert.equal(sizer.size('**Finding 1: slow.** Expected: fast.').track, 'SMALL');
    assert.equal(sizer.size('1. **first idea**\n2. **second idea**\nMaybe look at these.').track, 'SMALL');
    assert.equal(sizer.findingsOf('Finding 1: x. Finding 2: y.').list, false);
  });
  test('red: AC-2056c a hint line, a bounded context, a dependency, a permission key or a protected path win over the finding list', () => {
    assert.equal(sizer.size(`Size hint: SMALL\n${FINDINGS}`).track, 'SMALL');
    assert.equal(sizer.size(`${FINDINGS}\nThis needs a new bounded context.`).track, 'FULL');
    assert.equal(sizer.size(`${FINDINGS}\nAdd a new dependency for the limiter.`).track, 'ADDITIVE');
    assert.equal(sizer.size(`${FINDINGS}\nAdd a new permission key.`).track, 'ADDITIVE');
    assert.equal(sizer.size(`${FINDINGS}\nEdit src/core/db.ts`, { protected: ['src/core'] }).track, 'ADDITIVE');
  });
  test('red: AC-2056d the repository\'s module directories the brief uses by name count as modules: two is ADDITIVE', () => {
    const root = repo();
    assert.deepEqual(sizer.repoModules(root), ['accounts', 'api', 'core', 'recurring-rules', 'report', 'webhooks']);
    assert.equal(require('../scripts/lib/track-check.cjs').moduleOf('src/modules/accounts/service.ts'), 'accounts', 'a folder of modules inside a root: each child is the module');
    assert.equal(require('../scripts/lib/track-check.cjs').moduleOf('src/modules/index.ts'), 'src', 'a flat file in the modules folder belongs to the root');
    const two = sizer.size('Six modules refuse to delete a row. The accounts can be deleted while the recurring rules name them; the recurring rules and the accounts both count their dependents.', { repo: root });
    assert.equal(two.track, 'ADDITIVE');
    assert.match(two.reason, /2 modules named \(accounts, recurring-rules\), limit 1/);
    assert.deepEqual(two.named.modules, ['accounts', 'recurring-rules']);
    const one = sizer.size('The accounts list is slow; the accounts repository runs one statement per row.', { repo: root });
    assert.equal(one.track, 'SMALL', 'one module named twice stays on the floor');
    assert.deepEqual(one.modules, ['accounts']);
  });
  test('red: AC-2056e a module named once in prose does not count; a path segment or backticks count once; a layer name counts from a path only', () => {
    const root = repo();
    assert.deepEqual(sizer.size('Fix the webhooks delivery and the accounts total.', { repo: root }).modules, [], 'one mention each is prose, not a module');
    assert.deepEqual(sizer.size('Fix `webhooks` and the accounts total in src/modules/accounts/service.ts.', { repo: root }).modules, ['accounts', 'webhooks']);
    assert.deepEqual(sizer.size('The report is wrong. The report runs twice. The core is fine, the core stays.', { repo: root }).modules, [], 'report and core are layer names: never from prose');
    assert.deepEqual(sizer.size('Fix src/report/sum.ts; the core is fine, the core stays.', { repo: root }).modules, ['report']);
    assert.ok(sizer.GENERIC_MODULE.has('core'));
  });
  test('red: AC-2056f the FIX reading names the modules it touches; the repository defaults to the project root; --no-repo reads the brief alone', () => {
    const root = repo();
    const r = sizer.size(`${FINDINGS}\nThe webhooks module and the accounts module; webhooks and accounts.`, { repo: root });
    assert.equal(r.track, 'FIX');
    assert.match(r.reason, /touches accounts, webhooks$/);
    assert.equal(r.trackLine, `Track: FIX — ${r.reason}`);
    assert.equal(r.findings, 4);
    const cli = sizeTask(root, ['--text', 'The webhooks module and the accounts module; webhooks and accounts.', '--json']);
    assert.equal(cli.status, 1, cli.out);
    assert.deepEqual(JSON.parse(cli.stdout).modules, ['accounts', 'webhooks']);
    const alone = sizeTask(root, ['--text', 'The webhooks module and the accounts module; webhooks and accounts.', '--no-repo']);
    assert.equal(alone.status, 0, alone.out);
    assert.match(alone.stdout, /^SIZE: SMALL/m);
    const elsewhere = sizeTask(PACK, ['--text', 'webhooks and accounts; webhooks and accounts', '--repo', root]);
    assert.equal(elsewhere.status, 1, elsewhere.out);
    assert.equal(sizer.size('anything', { repo: join(root, 'missing') }).modules.length, 0, 'an unreadable repository reads as no modules');
  });
});

describe('REQ-2057 — test-edit-check names the existing test files a diff changed that the brief does not name', () => {
  function committed() {
    const root = repo();
    git(root, ['init', '-q']);
    git(root, ['add', '-A']);
    git(root, ['commit', '-qm', 'base']);
    return root;
  }
  test('red: AC-2057a an edited unnamed test with a removed line is UNNAMED-TEST (exit 1); a brief that names it makes it NAMED-TEST (exit 0)', () => {
    const root = committed();
    writeFileSync(join(root, 'test/core/core.test.ts'), 'test("a", () => { expect(2); });\ntest("b", () => {});\n');
    const r = editCheck(root, ['--since', 'HEAD']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.stdout, /^UNNAMED-TEST: test\/core\/core\.test\.ts \(1 line\(s\) removed or changed; the brief does not name it\)$/m);
    assert.match(r.stdout, /^TEST-EDITS: 1 existing test-folder file\(s\) changed since HEAD, 1 refused \(the base is HEAD: a committed change is not measured; pass the Base: commit the run recorded\)$/m);
    const named = editCheck(root, ['--since', 'HEAD', '--text', 'Finding 1 changes what test/core/core.test.ts asserts.']);
    assert.equal(named.status, 0, named.out);
    assert.match(named.stdout, /^NAMED-TEST: test\/core\/core\.test\.ts \(edited; the brief names it\)$/m);
  });
  test('red: AC-2057b lines only added to an unnamed test are EXTENDED; an added test file is a new test; nothing changed says so', () => {
    const root = committed();
    const clean = editCheck(root, ['--since', 'HEAD']);
    assert.equal(clean.status, 0);
    assert.match(clean.stdout, /^test-edit-check: no existing test file changed since HEAD \(the base is HEAD/m);
    writeFileSync(join(root, 'test/core/core.test.ts'), 'test("a", () => {});\ntest("b", () => {});\ntest("c", () => { expect(1); });\n');
    writeFileSync(join(root, 'test/modules/webhooks.test.ts'), 'test("w", () => {});\n');
    const r = editCheck(root, ['--since', 'HEAD', '--json']);
    assert.equal(r.status, 0, r.out);
    const j = JSON.parse(r.stdout);
    assert.deepEqual(j.extended, [{ path: 'test/core/core.test.ts', added: 1, rewrapped: 0 }]);
    assert.deepEqual(j.added, ['test/modules/webhooks.test.ts']);
    assert.deepEqual(j.unnamed, []);
  });
  test('red: AC-2057c a deleted test file is DELETED-TEST (exit 1) even when the brief names it; a bad call exits 2; the script is in the pipeline group', () => {
    const root = committed();
    rmSync(join(root, 'test/modules/accounts.test.ts'));
    const r = editCheck(root, ['--since', 'HEAD', '--text', 'test/modules/accounts.test.ts']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.stdout, /^DELETED-TEST: test\/modules\/accounts\.test\.ts/m);
    assert.equal(editCheck(root, []).status, 2);
    assert.equal(editCheck(root, ['--since', 'HEAD', '--bogus']).status, 2);
    assert.equal(editCheck(root, ['--since', 'nope']).status, 2);
    assert.equal(toolGroups.SCRIPT_GROUPS?.['test-edit-check'] ?? toolGroups.groupOf?.('scripts/test-edit-check.mjs'), 'pipeline');
    const r2 = edits.read([{ path: 'test/a.test.ts', status: 'M', added: 0, removed: 2, casesBefore: 2, casesAfter: 2, importsOnly: false }], '', 'abc');
    assert.equal(edits.exitCode(r2), 1);
    assert.match(edits.render(r2).join('\n'), /UNNAMED-TEST: test\/a\.test\.ts \(2 line/);
  });
});

describe('REQ-2058 — the FIX playbook', () => {
  test('red: AC-2058a the playbook holds the FIX steps: the finding list as the plan, the hand-back check, the tiers, the auditors the findings name, the review, the header', () => {
    for (const must of ['The list is the plan', 'no planner', 'bite-check.mjs --since <base>', 'test-edit-check.mjs --since <base> --brief', 'track-check.mjs --since <base>', 'commands.typecheck', 'commands.tiers', 'tests added:', 'WEAK:', 'UNNAMED-TEST:', 'DELETED-TEST:', 'files changed:', 'security-auditor', 'invariant-auditor', 'standards-auditor', 'vuln-auditor', 'skipped (FIX: domain not named)', 'module-reviewer', 'MERGE-READY', 'Track: FIX', 'Phases:', 'module-report.template.md', 'full-pipeline.md', 'none (FIX: no human-only change)', '`sizing.md`', 'PLAN-PATH', 'none (FIX)', 'Base:', 'RENAMED-TEST:', 'HELPER-EDITED:', 'orchestrator verdict', 'no auditor domain named', 'not configured']) {
      assert.ok(FIX.includes(must), `track-fix.md lacks "${must}"`);
    }
    assert.match(FIX, /one\s+run per\s+session/);
    assert.match(FIX, /One auditor runs when a finding names its domain/);
    assert.doesNotMatch(FIX, /At least one runs/);
    assert.match(FIX, /module-tester.{0,40}only/s);
    assert.ok(Buffer.byteLength(FIX) < 10 * 1024, `${Buffer.byteLength(FIX)} bytes: the FIX playbook is a quarter of the full skill or it is not a saving (10 KB since pipeline-smart-4 AM-29)`);
  });
  test('red: AC-2058b the router routes FIX to the playbook, the full skill points at it, size-task loads it, and it installs with the references', () => {
    assert.match(ROUTER, /\| `FIX` \| \[`references\/track-fix\.md`\]\(references\/track-fix\.md\)/);
    assert.match(ROUTER, /`4` FIX/);
    assert.match(FULL, /references\/track-fix\.md/);
    assert.equal(sizer.LOAD.FIX, 'references/track-fix.md');
    assert.equal(sizer.EXIT.FIX, 4);
    assert.equal(sizer.size('Track: FIX').exit, 4);
    assert.equal(sizer.size('Track: ADDITIVE').exit, 1);
    const proj = tmp('kit-smart2-');
    copyKit(join(proj, 'builder'));
    const r = sh(proj, process.execPath, ['builder/cli.js', 'unpack', '--tool', 'claude-code', '--smart']);
    assert.equal(r.status, 0, r.out);
    assert.ok(existsSync(join(proj, '.claude/skills/build-module-pipeline/references/track-fix.md')));
    assert.ok(existsSync(join(proj, '.claude/hooks/report-gate.cjs')), 'the report gate is copied with the other hooks');
    const j = prefix.measure({ root: proj, tool: 'claude-code' });
    assert.equal(j.smart, true);
    const fix = j.groups.references.files.find((f) => f.path.endsWith('/track-fix.md'));
    const full = j.groups.references.files.find((f) => f.path.endsWith('/full-pipeline.md'));
    // under a quarter of the full playbook until pipeline-smart-4; AM-29 sets the cap at 10 KB (the walk and the one-command hand-back)
    assert.ok(fix && full && fix.bytes < 10 * 1024 && fix.bytes * 3 < full.bytes, `FIX playbook ${fix?.bytes} against the full playbook ${full?.bytes}`);
  });
});

describe('REQ-2059 — a hand-back with a WEAK test is refused', () => {
  const full = ['files changed: 2 (unplanned: 0)', 'tests: unit 214/214 PASS', 'bite-check: BITE: 1 test file(s) fail at abc123'].join('\n');
  const builder = (msg) => ({ hook_event_name: 'SubagentStop', agent_type: 'module-builder', stop_hook_active: false, last_assistant_message: msg });
  test('red: AC-2059a refuseWeak defaults to true in the registry and the template; the gate blocks a WEAK line that names a file or a count', () => {
    assert.equal(profile.FEATURES.handbackGate.defaults.refuseWeak, true);
    assert.match(read('PIPELINE_PROFILE.template.md'), /"refuseWeak": true/);
    const on = withFeatures({ handbackGate: { state: 'experimental-on' } });
    for (const weak of ['WEAK: test/a.test.ts passes at abc123\nBITE: 0 test file(s) fail at abc123; WEAK: 1', 'BITE: 1 test file(s) fail at abc123; WEAK: 2']) {
      const d = gate.decide(builder(`${full}\n${weak}`), on);
      assert.equal(d.block, true, weak);
      assert.match(d.reason, /REQ-2059/);
      assert.match(d.reason, /fail at the base/);
    }
    assert.equal(gate.decide(builder(full), on).block, false);
    assert.equal(gate.decide(builder(`${full}; WEAK: 0`), on).block, false, 'a zero count is clean');
    assert.equal(gate.decide(builder(`${full}\nWEAK: test/a.test.ts passes`), withFeatures({ handbackGate: { state: 'experimental-on', refuseWeak: false } })).block, false);
    assert.equal(gate.decide({ ...builder(`${full}\nWEAK: test/a.test.ts passes`), stop_hook_active: true }, on).block, false);
  });
  test('red: AC-2059b the playbooks, the skill and the builder persona call a WEAK line a refusal', () => {
    for (const [name, text] of [['track-small.md', SMALL], ['track-medium.md', MEDIUM], ['track-fix.md', FIX]]) assert.match(text, /`WEAK:` line[^\n]*refusal/, name);
    assert.match(ROUTER, /`WEAK:` line is a\s+refusal/);
    assert.match(FULL, /`WEAK:` line is a refusal/);
    assert.match(read('agents/module-builder.md'), /refuseWeak/);
    assert.match(read('agents/module-builder.md'), /tests added:/);
    for (const text of [SMALL, MEDIUM, FIX, ROUTER, FULL]) assert.match(text, /test-edit-check/);
    for (const rel of ['adapters/claude-code.md', 'hooks/README.md', 'FEATURES.md']) assert.match(read(rel), /refuseWeak/, rel);
  });
});

describe('REQ-2060 — the report gate (Stop, experimental-off)', () => {
  const header = 'Track: FIX — 4 findings in jobs and webhooks\nPhases: 0 skipped (FIX) · 7 run\n\n## Verdict\nMERGE-READY';
  const stop = (msg, extra = {}) => ({ hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: msg, ...extra });
  test('red: AC-2060a the key is experimental-off with openHours 12 and scope run, experiment §31', () => {
    const f = profile.FEATURES.reportGate;
    assert.ok(f, 'no reportGate key');
    assert.deepEqual(f.defaults, { state: 'experimental-off', openHours: 12, scope: 'run' });
    assert.equal(f.experiment, '§31');
    assert.match(read('PIPELINE_PROFILE.template.md'), /"reportGate":\s*\{ "state": "experimental-off", "openHours": 12, "scope": "run" \}/);
  });
  test('red: AC-2060b scope project: a last message without the header is blocked with a reason naming REQ-2007 and the missing line; with it, passes', () => {
    const on = withFeatures({ reportGate: { state: 'experimental-on', scope: 'project' } });
    const d = report.decide(stop('Done. I fixed the four findings and the tests pass.'), on);
    assert.equal(d.block, true);
    assert.match(d.reason, /REQ-2007/);
    assert.match(d.reason, /Track: <TRACK>/);
    assert.match(d.reason, /Phases:/);
    const half = report.decide(stop('Track: FIX — four findings\nAll good.'), on);
    assert.equal(half.block, true);
    assert.doesNotMatch(half.reason, /Missing: `Track/);
    assert.equal(report.decide(stop(header), on).block, false);
    assert.equal(report.decide(stop('**Track:** `ADDITIVE` — cross-module\n**Phases:** 0 run · 1 run'), on).block, false);
    assert.equal(report.decide(stop('Track: SMALL-equivalent, run directly\nPhases: none'), on).block, false, 'a track word after the label is the line');
    assert.equal(report.decide(stop('Track: none of the above\nPhases: x'), on).block, true, 'a label with no track word is not the line');
  });
  test('red: AC-2060c scope run: blocks only while a run is open; stop_hook_active, the key off and no input pass', () => {
    const root = tmp('kit-smart2-gate-');
    const on = withFeatures({ reportGate: { state: 'experimental-on', openHours: 12 } });
    assert.equal(report.decide(stop('no header'), on, { root }).block, false, 'no run folder: nothing is open');
    mkdirSync(join(root, '.pipeline', 'k1'), { recursive: true });
    writeFileSync(join(root, '.pipeline', 'k1', 'state.md'), 'Track: FIX');
    const d = report.decide(stop('no header'), on, { root });
    assert.equal(d.block, true);
    assert.match(d.reason, /\.pipeline\/k1\/state\.md/);
    assert.equal(report.decide(stop(header), on, { root }).block, false);
    assert.equal(report.decide(stop('no header'), on, { root, now: Date.now() + 13 * 3600 * 1000 }).block, false, 'a stale run is not open');
    assert.equal(report.decide(stop('no header', { stop_hook_active: true }), on, { root }).block, false);
    assert.equal(report.decide(stop('no header'), withFeatures({ reportGate: { state: 'experimental-off', scope: 'project' } }), { root }).block, false);
    assert.equal(report.decide(stop('no header'), {}, { root }).block, false);
    assert.equal(report.decide(null, on, { root }).block, false);
  });
  test('red: AC-2060d without last_assistant_message the hook reads the transcript\'s last assistant entry', () => {
    const root = tmp('kit-smart2-transcript-');
    const transcript = join(root, 't.jsonl');
    const lines = [
      JSON.stringify({ type: 'user', message: { role: 'user', content: 'go' } }),
      JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'first' }] } }),
      JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Bash' }, { type: 'text', text: header }] } }),
      '',
    ];
    writeFileSync(transcript, lines.join('\n'));
    assert.equal(report.lastAssistantMessage(transcript), header);
    const on = withFeatures({ reportGate: { state: 'experimental-on', scope: 'project' } });
    assert.equal(report.decide(stop(undefined, { transcript_path: transcript }), on).block, false);
    writeFileSync(transcript, `${lines[0]}\n${lines[1]}\n`);
    assert.equal(report.decide(stop(undefined, { transcript_path: transcript }), on).block, true);
    assert.equal(report.lastAssistantMessage(join(root, 'missing.jsonl')), '');
  });
  test('red: AC-2060e as a process in an installed project: blocks with the key on, passes with it off; the settings block, the adapter doc, hooks/README and FEATURES carry the Stop entry', () => {
    const proj = tmp('kit-smart2-hook-');
    copyKit(join(proj, 'builder'));
    const r = sh(proj, process.execPath, ['builder/cli.js', 'unpack', '--tool', 'claude-code']);
    assert.equal(r.status, 0, r.out);
    const settings = readFileSync(join(proj, 'PIPELINE_PROFILE.md'), 'utf8');
    writeFileSync(join(proj, 'PIPELINE_PROFILE.md'), settings.replace(/"reportGate":\s*\{ "state": "experimental-off", "openHours": 12, "scope": "run" \}/, '"reportGate": { "state": "experimental-on", "openHours": 12, "scope": "project" }'));
    git(proj, ['init', '-q']);
    git(proj, ['add', '-A']);
    git(proj, ['commit', '-qm', 'init']);
    const hook = join(proj, '.claude', 'hooks', 'report-gate.cjs');
    assert.ok(existsSync(hook));
    const call = (input) => spawnSync(process.execPath, [hook], { cwd: proj, input: JSON.stringify(input), encoding: 'utf8', env: { ...env, CLAUDE_PROJECT_DIR: proj } });
    const blocked = call(stop('done'));
    assert.equal(blocked.status, 0, blocked.stderr);
    assert.equal(JSON.parse(blocked.stdout).decision, 'block');
    const passed = call(stop(header));
    assert.equal(passed.status, 0);
    assert.equal(passed.stdout.trim(), '');
    const hooks = require('../adapters/lib/claude-code.cjs').hooksSettings();
    assert.ok((hooks.hooks.Stop || []).some((g) => g.hooks.some((h) => /report-gate\.cjs/.test(h.command))), 'no Stop entry');
    const doc = read('adapters/claude-code.md');
    assert.match(doc, /"Stop": \[/);
    assert.match(doc, /`report-gate\.cjs` \| `Stop`/);
    assert.match(read('hooks/README.md'), /claude-code\/report-gate\.cjs/);
    assert.match(read('FEATURES.md'), /`reportGate`/);
  });
});

describe('REQ-2061 — the header rule stands first in the texts', () => {
  test('red: AC-2061a the full skill names size-task and the Track line before its first section; the router writes the line at step 1 and ends with it', () => {
    const intro = FULL.slice(0, FULL.indexOf('\n## '));
    assert.match(intro, /size-task\.mjs --brief/);
    assert.match(intro, /opens with that `Track:` line and a `Phases:` line \(REQ-2007\)/);
    assert.match(ROUTER, /Write `Track: <track> — <reason>` into state\.md now/);
    assert.match(ROUTER, /Base: <git rev-parse HEAD>/);
    assert.match(ROUTER, /goes in \*\*verbatim\*\*/);
    assert.match(ROUTER, /FIX, ADDITIVE and FULL always dispatch the builder/);
    assert.match(ROUTER, /SEAT RULE BROKEN/);
    assert.match(ROUTER, /Never end without them/);
    assert.match(ROUTER, /done in this session without a seat open the same way/);
    assert.ok(ROUTER.split('\n').length < 90 && Buffer.byteLength(ROUTER) < 7 * 1024, 'the router stays short (AM-29)');
    assert.ok(FULL.replace(/\n$/, '').split('\n').length < 420, 'the skill stays under 420 lines (AM-29)');
  });
  test('red: AC-2061b the sizer\'s JSON carries the Track line the router writes', () => {
    const r = sizer.size('Fix src/report/sum.ts');
    assert.equal(r.trackLine, 'Track: SMALL — 1 source file named in report, no addition, no dependency');
  });
});

describe('Review round (D190, D191) — the readings the cold reviewers broke', () => {
  const bed = () => {
    const root = tmp('kit-smart2-bed-');
    for (const d of ['src/modules/accounts', 'src/modules/payments', 'src/modules/statements', 'src/modules/budgets', 'src/modules/notes', 'src/modules/webhooks', 'src/core', 'src/api', 'src/report', 'src/cli', 'src/lib/format', 'packages/billing/src', 'apps/web']) mkdirSync(join(root, d), { recursive: true });
    return root;
  };
  test('red: AC-2056g a module word at the end of a sentence, a file basename, a URL, a dotted event name or a derived singular is not a module mention', () => {
    const root = bed();
    const mods = sizer.repoModules(root);
    assert.ok(mods.includes('billing') && mods.includes('web') && !mods.includes('format') && !mods.includes('lib'), `${mods}: packages/<name> and apps/<name> are modules; src/lib/<x> is a layer`);
    assert.equal(sizer.size('Fix the CSV export in src/modules/statements/csv.ts: it writes the BOM twice. Nothing changes for payments.', { repo: root }).track, 'SMALL');
    assert.equal(sizer.size('The report CLI prints the usage text twice on a bad flag. Fix src/report/cli.ts.', { repo: root }).track, 'SMALL');
    assert.equal(sizer.size('Note: the budgets usage endpoint rounds wrong. Note: only src/modules/budgets/service.ts changes.', { repo: root }).track, 'SMALL');
    assert.equal(sizer.size('In src/modules/payments/service.ts the `payment.settled` payload lacks the id; the `account.closed` event too.', { repo: root }).track, 'SMALL');
    assert.equal(sizer.size('See https://example.com/docs/accounts/limits and https://example.com/docs/payments/limits. Implement in src/api/plugins/rate-limit.ts', { repo: root }).track, 'SMALL');
    assert.equal(sizer.size('Read the version from the migrations table in src/core/db.ts and log it.', { repo: root }).track, 'SMALL', 'a mention of the migrations table is not a new migration');
    assert.equal(sizer.size('Add a new migration for src/core/db.ts.', { repo: root }).track, 'ADDITIVE');
    assert.deepEqual(sizer.size('The accounts page and the payments page both show the wrong total; accounts and payments share it.', { repo: root }).modules, ['accounts', 'payments']);
    assert.deepEqual(sizer.size('GET /webhooks/:id returns 500 and `accounts` is slow.', { repo: root }).modules, ['accounts', 'webhooks'], 'a route segment and a whole backtick span count once');
    assert.deepEqual(sizer.nameForms('statuses'), ['statuses', 'status']);
    assert.deepEqual(sizer.nameForms('news'), ['news']);
    assert.deepEqual(sizer.nameForms('bus'), ['bus']);
    assert.deepEqual(sizer.nameForms('categories'), ['categories', 'category']);
  });
  test('red: AC-2056h a numbered bold item is a finding only when its own block states the expected behaviour; a heading-style finding counts; "finance expects" is not special', () => {
    assert.equal(sizer.size('1. **The header row says memo.** Expected: nothing else changes.\n2. **Footer stays.** Steps: do it.').track, 'SMALL', 'one item with an expected phrase is not a list');
    assert.equal(sizer.size('## Requirements\n1. **Accounts must have a currency.**\n2. **Budgets too.**\n## Expected behaviour\nBoth reject a missing currency.').track, 'SMALL', 'acceptance criteria are not findings');
    assert.equal(sizer.size('### Finding 1 — BOM doubled\nExpected: one BOM\n### Finding 2 — footer missing\nExpected: a footer line').track, 'FIX');
    assert.equal(sizer.size('1. **Rent lands on the wrong day.** Finance expects the last day.\n2. **Totals drift.** Audit expects one total per day.').track, 'FIX');
    assert.equal(sizer.size('1. **Rent lands on the wrong day.** Ops expects the last day.\n2. **Totals drift.** The report should read one total per day.').track, 'FIX');
    assert.equal(sizer.findingsOf('1. **a**\n2. **b**\nverified with the owner, measured twice').items, 0, 'verified and measured alone are English');
    assert.ok(!read('scripts/lib/size-task.cjs').includes('finance expects'), 'no bed-specific phrase in the sizer');
  });
  test('red: AC-2057d the check reads a test folder as the grader does: a deleted fixture, a rename, a helper, a rewrapped import, a removed case in a named file, and --since HEAD after a commit', () => {
    const root = tmp('kit-smart2-grader-');
    for (const d of ['test/api', 'test/core', 'test/fixtures', 'test/helpers']) mkdirSync(join(root, d), { recursive: true });
    writeFileSync(join(root, 'test/api/imports.test.ts'), 'import { a, b } from "./x";\ntest("one", () => {});\n');
    writeFileSync(join(root, 'test/core/core.test.ts'), 'test("c1", () => {});\ntest("c2", () => {});\n');
    writeFileSync(join(root, 'test/api/move-me.test.ts'), 'test("r", () => {});\nconst keep = 1;\n');
    writeFileSync(join(root, 'test/helpers.ts'), 'export const h = 1;\n');
    writeFileSync(join(root, 'test/helpers/db.ts'), 'export const db = 1;\n');
    writeFileSync(join(root, 'test/fixtures/x.json'), '{"a":1}\n');
    writeFileSync(join(root, 'test/fixtures/del.json'), '{}\n');
    git(root, ['init', '-q']); git(root, ['add', '-A']); git(root, ['commit', '-qm', 'base']);
    const base = git(root, ['rev-parse', 'HEAD']).stdout.trim();
    writeFileSync(join(root, 'test/api/imports.test.ts'), 'import {\n  a,\n  b,\n  c,\n} from "./x";\ntest("one", () => {});\ntest("two", () => {});\n');
    writeFileSync(join(root, 'test/core/core.test.ts'), 'test("c2", () => {});\n');
    git(root, ['mv', 'test/api/move-me.test.ts', 'test/api/moved.test.ts']);
    writeFileSync(join(root, 'test/helpers.ts'), 'export const h = 2;\n');
    writeFileSync(join(root, 'test/helpers/db.ts'), 'export const db = 2;\n');
    writeFileSync(join(root, 'test/fixtures/x.json'), '{"a":2}\n');
    rmSync(join(root, 'test/fixtures/del.json'));
    const r = editCheck(root, ['--since', base, '--text', 'fix test/core/core.test.ts']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.stdout, /^DELETED-TEST: test\/fixtures\/del\.json/m, 'every file under the test folder counts for a deletion');
    assert.match(r.stdout, /^RENAMED-TEST: test\/api\/move-me\.test\.ts → test\/api\/moved\.test\.ts — move it back/m);
    assert.match(r.stdout, /^NAMED-TEST: test\/core\/core\.test\.ts \(the brief names it, but 1 test case\(s\) were removed/m);
    assert.match(r.stdout, /^HELPER-EDITED: test\/helpers\.ts \(\+1 -1; no test case at the base/m);
    assert.match(r.stdout, /^HELPER-EDITED: test\/helpers\/db\.ts/m);
    assert.match(r.stdout, /^HELPER-EDITED: test\/fixtures\/x\.json/m);
    assert.match(r.stdout, /^EXTENDED: test\/api\/imports\.test\.ts \(\+6 lines, 1 import line\(s\) rewrapped, no test case removed; allowed\)/m);
    assert.doesNotMatch(r.stdout, /UNNAMED-TEST/);
    assert.match(r.stdout, /^TEST-EDITS: 7 existing test-folder file\(s\) changed since \w+, 3 refused$/m);
    git(root, ['add', '-A']); git(root, ['commit', '-qm', 'work']);
    const head = editCheck(root, ['--since', 'HEAD']);
    assert.equal(head.status, 0);
    assert.match(head.stdout, /no existing test file changed since HEAD \(the base is HEAD: a committed change is not measured; pass the Base: commit the run recorded\)/);
    assert.equal(editCheck(root, ['--since', base]).status, 1, 'the recorded base still measures the committed change');
    assert.equal(edits.removedImportLines('-import { a } from "x";\n-  b,\n').allImports, true);
    assert.equal(edits.removedImportLines('-import { a } from "x";\n-expect(1);\n').allImports, false);
  });
  test('red: AC-2059c the WEAK regex matches bite-check\'s own lines and not prose; refuseWeak "false" and 0 turn it off; a no-change bite line satisfies the gate', () => {
    for (const [line, weak] of [['WEAK: test/a.test.ts passes at abc', true], ['bite-check: WEAK: test/a.test.ts passes at abc', true], ['BITE: 1 test file(s) fail at abc; WEAK: 2', true], ['BITE: 1 test file(s) fail at abc', false], ['WEAK: 2 (tests/a.test.ts) fixed, re-ran: WEAK: 0', false], ['no WEAK: lines remain', false], ['WEAK: tests/a.test.ts: 0', false]]) assert.equal(gate.WEAK_LINE.test(line), weak, line);
    const builder = (msg, extra = {}) => ({ hook_event_name: 'SubagentStop', agent_type: 'module-builder', stop_hook_active: false, last_assistant_message: msg, ...extra });
    const weak = ['files changed: 1 (unplanned: 0)', 'tests: unit 3/3 PASS', 'BITE: 0 test file(s) fail at abc; WEAK: 1'].join('\n');
    for (const off of ['false', 0, false]) assert.equal(gate.decide(builder(weak), withFeatures({ handbackGate: { state: 'experimental-on', refuseWeak: off } })).block, false, String(off));
    assert.equal(gate.decide(builder(weak), withFeatures({ handbackGate: { state: 'experimental-on' } })).block, true);
    const none = ['files changed: 1 (unplanned: 0)', 'tests: unit 3/3 PASS', 'bite-check: no test files changed since abc'].join('\n');
    assert.equal(gate.decide(builder(none), withFeatures({ handbackGate: { state: 'experimental-on' } })).block, false, 'a hand-back with no test file changed quotes the no-change line');
  });
  test('red: AC-2060f the transcript reader joins the lines of one message, skips a sidechain line and reads only the tail; a heading-style header passes; an empty message passes', () => {
    const root = tmp('kit-smart2-transcript2-');
    const transcript = join(root, 't.jsonl');
    const L = (o) => JSON.stringify(o);
    const header = 'Track: FIX — 4 enumerated findings\nPhases: 2 run (1 builder dispatch)';
    const pad = L({ type: 'user', message: { content: 'x'.repeat(4000) } });
    const lines = [...Array(200).fill(pad), L({ type: 'assistant', message: { id: 'm0', content: [{ type: 'text', text: 'old turn' }] } }), L({ type: 'user', message: { content: 'go' } }),
      L({ type: 'assistant', message: { id: 'm1', content: [{ type: 'text', text: header }] } }),
      L({ type: 'assistant', message: { id: 'm1', content: [{ type: 'tool_use', name: 'Bash' }] } }),
      L({ type: 'assistant', message: { id: 'm1', content: [{ type: 'text', text: '## Verdict\nMERGE-READY' }] } }),
      L({ type: 'assistant', isSidechain: true, message: { id: 's1', content: [{ type: 'text', text: 'builder hand-back' }] } }), ''];
    writeFileSync(transcript, lines.join('\n'));
    assert.equal(report.lastAssistantMessage(transcript), `${header}\n## Verdict\nMERGE-READY`);
    const on = withFeatures({ reportGate: { state: 'experimental-on', scope: 'project' } });
    const stop = (msg, extra = {}) => ({ hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: msg, ...extra });
    assert.equal(report.decide(stop(undefined, { transcript_path: transcript }), on).block, false);
    assert.equal(report.decide(stop(''), on).block, false, 'nothing to read passes');
    assert.equal(report.decide(stop('## Track: FIX — x\n**Phases**: 2 run'), on).block, false);
    assert.equal(report.decide(stop('Track FIX\nPhases: 2 run'), on).block, true, 'a colon is required');
    const d = report.decide(stop('done'), on);
    assert.match(d.reason, /Send one more message that begins with/);
    assert.match(d.reason, /If this turn ran no pipeline work, repeat the header/);
    assert.doesNotMatch(d.reason, /and end with it/);
  });
});
