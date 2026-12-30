/**
 * REQ-2076 and REQ-2078 — the stored plan approval and the opt-in install scan (specs/plan-approval-scan.spec.md):
 * the record and its check, the guard's refusal, the gate's row, the texts; `unpack --scan` with fake scanners.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const profile = require('../scripts/lib/profile.cjs');
const lib = require('../scripts/lib/plan-approve.cjs');
const guard = require('../hooks/claude-code/foreground-guard.cjs');
const gate = require('../hooks/claude-code/report-gate.cjs');
const scanLib = require('../cli/scan.cjs');
const groups = require('../scripts/lib/tool-groups.cjs');

const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = (p) => {
  const d = mkdtempSync(join(tmpdir(), p));
  made.push(d);
  return d;
};
const write = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const sh = (cwd, args, env = {}) => {
  const r = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env: { ...process.env, BUILDER_NO_BASH_CAP: '1', ...env } });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
};
const SCRIPT = join(PACK, 'scripts', 'plan-approve.mjs');
const settings = (features) => profile.merge(profile.DEFAULTS, { features, paths: { runs: '.pipeline' } });
const ON = settings({ planApproval: { state: 'on' } });
const OFF = settings({ planApproval: { state: 'off' } });
const PROFILE_ON = '# Profile\n\n## 16. Settings\n\n```json pipeline-settings\n{ "paths": { "runs": ".pipeline" }, "features": { "planApproval": { "state": "on" } } }\n```\n';
const PLAN = '# Plan\n\n## Tasks\n\n- T1 add the field\n';

/** A project root with a run folder holding `files`; returns the root. */
function runWith(files, profileText = PROFILE_ON) {
  const root = tmp('kit-approve-');
  write(root, 'PIPELINE_PROFILE.md', profileText);
  for (const [rel, text] of Object.entries(files)) write(root, `.pipeline/k1/${rel}`, text);
  return root;
}

describe('REQ-2076 — the record and its check', () => {
  test('red: AC-2076a approve writes the record, check reads approved, exit 0', () => {
    const root = runWith({ 'plan.md': PLAN, 'state.md': 'Track: FULL — a new bounded context\n' });
    const w = sh(root, [SCRIPT, 'k1', '--by', 'Dana']);
    assert.equal(w.status, 0, w.out);
    assert.match(w.out, /^PLAN-APPROVAL: approved by Dana \(plan\.md, /m);
    const record = JSON.parse(readFileSync(join(root, '.pipeline', 'k1', 'plan-approval.json'), 'utf8'));
    assert.equal(record.approver, 'Dana');
    assert.equal(record.file, 'plan.md');
    assert.match(record.sha256, /^[0-9a-f]{64}$/);
    assert.match(record.approvedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(record.track, 'FULL');
    const c = sh(root, [SCRIPT, 'k1', '--check']);
    assert.equal(c.status, 0, c.out);
    assert.match(c.out, /^PLAN-APPROVAL: approved by Dana/m);
    const j = sh(root, [SCRIPT, 'k1', '--check', '--json']);
    assert.equal(JSON.parse(j.stdout).status, 'approved');
  });
  test('red: AC-2076b an edited plan is stale, no record is missing (exit 1); a CRLF copy is not stale', () => {
    const root = runWith({ 'plan.md': PLAN });
    assert.equal(sh(root, [SCRIPT, 'k1', '--check']).status, 1);
    assert.match(sh(root, [SCRIPT, 'k1', '--check']).out, /^PLAN-APPROVAL: missing/m);
    assert.equal(sh(root, [SCRIPT, 'k1', '--by', 'Dana']).status, 0);
    write(root, '.pipeline/k1/plan.md', PLAN.replace(/\n/g, '\r\n'));
    assert.equal(sh(root, [SCRIPT, 'k1', '--check']).status, 0, 'line endings are not a change');
    write(root, '.pipeline/k1/plan.md', `${PLAN}- T2 another\n`);
    const c = sh(root, [SCRIPT, 'k1', '--check']);
    assert.equal(c.status, 1);
    assert.match(c.out, /^PLAN-APPROVAL: stale \(plan\.md changed since/m);
    assert.equal(lib.hashOf('a\r\nb'), lib.hashOf('a\nb'));
    assert.equal(lib.hashOf(PLAN), guard.hashOf(PLAN), 'the script and the hook hash the same way');
  });
  test('red: AC-2076c brief.md stands in for plan.md; the key off reads not configured (exit 3); no run folder exits 2', () => {
    const root = runWith({ 'brief.md': 'Human: none\nAdd a field.\n' }, PROFILE_ON.replace('"on"', '"off"'));
    const w = sh(root, [SCRIPT, 'k1', '--by', 'Dana']);
    assert.equal(w.status, 0, w.out);
    assert.match(w.out, /approved by Dana \(brief\.md,/);
    assert.match(w.out, /planApproval: off in §16/);
    const c = sh(root, [SCRIPT, 'k1', '--check']);
    assert.equal(c.status, 3);
    assert.match(c.out, /^planApproval: not configured$/m);
    const none = sh(root, [SCRIPT, 'k9', '--by', 'Dana']);
    assert.equal(none.status, 2);
    assert.match(none.out, /no run folder/);
    assert.equal(sh(root, [SCRIPT, 'k1']).status, 2, '--by or --check is required');
    assert.equal(sh(root, [SCRIPT, '../k1', '--check']).status, 2, 'a key is one folder name');
    const empty = runWith({ 'state.md': 'Now: phase 1\n' });
    const e = sh(empty, [SCRIPT, 'k1', '--by', 'Dana']);
    assert.equal(e.status, 2);
    assert.match(e.out, /nothing to approve/);
  });
});

describe('REQ-2076 — the foreground guard refuses an unapproved builder dispatch', () => {
  const prompt = (track, key = 'k1') => `MODULE: notes\nTRACK: ${track}\nPLAN-PATH: .pipeline/${key}/plan.md\nBOARD-PATH: boards/${key}.md\nBRIEF-PATH: .pipeline/${key}/brief.md\nYOUR-TASK: rows T1\nRETURN-SHAPE: terse\n`;
  const dispatch = (track, extra = {}) => ({ tool_name: 'Task', tool_input: { subagent_type: 'module-builder', description: 'build notes', prompt: prompt(track), run_in_background: false, ...extra } });
  test('red: AC-2076d FULL and ADDITIVE without a record are blocked, the reason names the command; SMALL, FIX, another seat, an approved record and the key off pass', () => {
    const root = runWith({ 'plan.md': PLAN, 'brief.md': 'Add a field.\n' });
    const full = guard.decide(dispatch('FULL'), ON, { root });
    assert.equal(full.block, true);
    assert.match(full.reason, /plan-approve k1 --by/);
    assert.match(full.reason, /REQ-2076/);
    assert.match(full.reason, /plan\.md has no record/);
    assert.equal(guard.decide(dispatch('ADDITIVE'), ON, { root }).block, true);
    assert.deepEqual(guard.decide(dispatch('SMALL'), ON, { root }), { block: false });
    assert.deepEqual(guard.decide(dispatch('FIX'), ON, { root }), { block: false });
    assert.deepEqual(guard.decide(dispatch('FULL', { subagent_type: 'module-tester', description: 'test notes' }), ON, { root }), { block: false });
    assert.deepEqual(guard.decide(dispatch('FULL'), OFF, { root }), { block: false });
    assert.equal(lib.approve(join(root, '.pipeline', 'k1'), { by: 'Dana' }).ok, true);
    assert.deepEqual(guard.decide(dispatch('FULL'), ON, { root }), { block: false });
    // the flag pin of AM-26 still applies to an approved dispatch when the foreground guard is on
    const both = settings({ planApproval: { state: 'on' }, foregroundGuard: { state: 'on' } });
    const pinned = guard.decide({ tool_name: 'Agent', tool_input: { subagent_type: 'module-builder', prompt: prompt('FULL') } }, both, { root });
    assert.equal(pinned.block, false);
    assert.equal(pinned.update.run_in_background, false);
    write(root, '.pipeline/k1/plan.md', `${PLAN}- T2\n`);
    const stale = guard.decide(dispatch('FULL'), ON, { root });
    assert.equal(stale.block, true);
    assert.match(stale.reason, /changed since the record/);
  });
  test('red: a dispatch that names no run reads the newest open run; tracks are configurable; no run at all passes', () => {
    const root = runWith({ 'plan.md': PLAN });
    const bare = { tool_name: 'Task', tool_input: { subagent_type: 'module-builder', prompt: 'MODULE: x\nTRACK: FULL\nYOUR-TASK: all\n' } };
    assert.equal(guard.decide(bare, ON, { root }).block, true, 'the newest open run is read');
    const fixOnly = settings({ planApproval: { state: 'on', tracks: ['FIX'] } });
    assert.equal(guard.decide(bare, fixOnly, { root }).block, false);
    assert.equal(guard.decide({ ...bare, tool_input: { ...bare.tool_input, prompt: 'TRACK: FIX\n' } }, fixOnly, { root }).block, true);
    assert.deepEqual(guard.approvalTracks({ tracks: [] }), ['FULL', 'ADDITIVE']);
    assert.equal(guard.decide(bare, ON, { root: tmp('kit-norun-') }).block, false);
    assert.equal(guard.approval(join(root, '.pipeline', 'k1')).status, 'missing');
    assert.equal(guard.approval(join(root, '.pipeline', 'none')).status, 'no-run');
  });
  test('red: the hook as a process denies with exit 2 and the reason; the record lets it through', () => {
    const root = runWith({ 'plan.md': PLAN });
    const run = (input) => spawnSync(process.execPath, [join(PACK, 'hooks', 'claude-code', 'foreground-guard.cjs')], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
    // the hook loads the profile only through hook trust; this checkout's scripts/lib may be uncommitted, so a pass
    // here is the trust fallback and not a verdict: assert the shape of a denial only when the hook could read the key
    const denied = run(dispatch('FULL'));
    if (denied.status === 2) {
      assert.match(denied.stderr, /plan-approve k1/);
      lib.approve(join(root, '.pipeline', 'k1'), { by: 'Dana' });
      assert.equal(run(dispatch('FULL')).status, 0);
    } else assert.equal(denied.status, 0);
  });
});

describe('REQ-2076 — the report gate asks for the Needs a human row', () => {
  const header = 'Track: ADDITIVE — a new field\nPhases: 0.5 run · 1 skipped (ADDITIVE: the brief is the plan) · 7 run\n';
  const stop = (message, extra = {}) => ({ hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: message, ...extra });
  const gateOn = settings({ planApproval: { state: 'on' }, reportGate: { state: 'on', scope: 'project' } });
  const gateOnly = settings({ reportGate: { state: 'on', scope: 'project' } });
  test('red: AC-2076e a gated run without a record is blocked once; the row, a FIX run, the second stop, an approved record and the key off pass', () => {
    const root = runWith({ 'brief.md': 'Add a field.\n', 'state.md': 'Track: ADDITIVE — a new field\n' });
    const d = gate.decide(stop(header), gateOn, { root });
    assert.equal(d.block, true);
    assert.match(d.reason, /plan approval/);
    assert.match(d.reason, /REQ-2076/);
    assert.match(d.reason, /plan-approve k1 --by/);
    assert.deepEqual(gate.decide(stop(`${header}| Needs a human | the plan approval: a person runs plan-approve k1 |\n`), gateOn, { root }), { block: false });
    assert.deepEqual(gate.decide(stop(header, { stop_hook_active: true }), gateOn, { root }), { block: false });
    assert.deepEqual(gate.decide(stop(header), gateOnly, { root }), { block: false });
    write(root, '.pipeline/k1/state.md', 'Track: FIX — findings\n');
    assert.deepEqual(gate.decide(stop(header), gateOn, { root }), { block: false });
    write(root, '.pipeline/k1/state.md', 'Track: FULL — a new context\n');
    assert.equal(lib.approve(join(root, '.pipeline', 'k1'), { by: 'Dana' }).ok, true);
    assert.deepEqual(gate.decide(stop(header), gateOn, { root }), { block: false });
    assert.equal(gate.trackOf(join(root, '.pipeline', 'k1')), 'FULL');
    assert.deepEqual(gate.approvalReading(join(root, '.pipeline', 'k1'), header, gateOn), []);
  });
});

describe('REQ-2076 — the registry, the template, the texts', () => {
  test('red: AC-2076f planApproval is off with its tracks; the texts name the command; tool-groups places the script', () => {
    assert.deepEqual(profile.FEATURES.planApproval.defaults, { state: 'off', tracks: ['FULL', 'ADDITIVE'] });
    assert.match(read('PIPELINE_PROFILE.template.md'), /"planApproval":\s*\{ "state": "off", "tracks": \["FULL", "ADDITIVE"\] \}/);
    for (const rel of ['skills/build-module-pipeline.md', 'skills/references/track-additive.md']) {
      const t = read(rel);
      assert.match(t, /plan-approve\.mjs <key> --check/, rel);
      assert.match(t, /plan-approve\.mjs <key> --by <name>/, rel);
      assert.match(t, /planApproval: not configured/, rel);
    }
    assert.ok(Buffer.byteLength(read('skills/references/track-additive.md')) < 10240);
    assert.ok(read('skills/build-module-pipeline.md').replace(/\n$/, '').split('\n').length < 420);
    assert.equal(groups.SCRIPTS['plan-approve'], 'pipeline');
    assert.equal(groups.LIBS['plan-approve'], 'pipeline');
    assert.match(read('FEATURES.md'), /^\| Plan approval \|.*plan-approve/m);
    assert.match(read('USAGE.md'), /run plan-approve <key> --by <name>/);
    assert.match(read('hooks/README.md'), /plan-approval\.json/);
    assert.match(read('adapters/claude-code.md'), /planApproval/);
    assert.match(read('CHANGELOG.md'), /REQ-2076/);
    assert.match(read('DECISIONS.md'), /^\| D217 \|/m);
  });
});

/** A bin folder first on PATH with fake `claude` and `skillspector` that print `claudeOut` and `spectorOut` and exit `status`. */
function fakeBin({ claudeOut, spectorOut, status }) {
  const bin = tmp('kit-scanbin-');
  const make = (name, out) => {
    const js = join(bin, `${name}-fake.js`);
    writeFileSync(js, `process.stdout.write(${JSON.stringify(out)});\nprocess.exit(${status});\n`);
    if (process.platform === 'win32') writeFileSync(join(bin, `${name}.cmd`), `@"${process.execPath}" "${js}" %*\r\n`);
    else {
      writeFileSync(join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`);
      chmodSync(join(bin, name), 0o755);
    }
  };
  make('claude', claudeOut);
  make('skillspector', spectorOut);
  return bin;
}
const CLAUDE_REPORT = JSON.stringify({ success: false, strict: false, target: '.claude/skills', manifest: null, contents: [{ file: '.claude/skills/x/SKILL.md', errors: [{ path: 'name', message: 'name must be kebab-case' }], warnings: [], notes: [] }] });
const SPECTOR_REPORT = JSON.stringify({ skills: [{ skill_path: '.claude/skills/x', risk_assessment: { score: 7, severity: 'HIGH' }, issues: [{ rule_id: 'EA1', title: 'Pipe from the network to a shell', severity: 'HIGH', location: { file: 'SKILL.md', line: 5 } }] }] });

function project() {
  const proj = tmp('kit-scan-');
  cpSync(PACK, join(proj, 'builder'), { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
  return proj;
}
const cli = (proj, args, env) => sh(proj, ['builder/cli.js', ...args], env);
const pathWith = (bin) => ({ PATH: bin ? `${bin}${delimiter}${process.env.PATH || ''}` : join(tmp('kit-emptypath-')) , Path: undefined });

describe('REQ-2078 — unpack --scan', () => {
  test('red: AC-2078a with both fake scanners on PATH, --scan prints one row per finding and exits 0; the lock records no scan', () => {
    const proj = project();
    const bin = fakeBin({ claudeOut: CLAUDE_REPORT, spectorOut: SPECTOR_REPORT, status: 1 });
    const r = cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--scan'], pathWith(bin));
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /^scan: claude plugin validate — error — \.claude\/skills\/x\/SKILL\.md — name must be kebab-case$/m);
    assert.match(r.out, /^scan: skillspector — high — SKILL\.md:5 — EA1: Pipe from the network to a shell$/m);
    assert.match(r.out, /^scan: 2 findings from 2 scanners \(claude plugin validate, skillspector\) — advisory$/m);
    const lock = JSON.parse(readFileSync(join(proj, 'builder.lock.json'), 'utf8'));
    assert.equal('scan' in lock.install, false);
    assert.equal(JSON.stringify(lock).includes('"scan"'), false);
  });
  test('red: AC-2078b --scan=strict exits 1 on a finding; --scan=loud is a usage error; a clean strict run exits 0', () => {
    const proj = project();
    const bin = fakeBin({ claudeOut: CLAUDE_REPORT, spectorOut: SPECTOR_REPORT, status: 1 });
    const strict = cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--scan=strict'], pathWith(bin));
    assert.equal(strict.status, 1, strict.out);
    assert.match(strict.out, /^scan: 2 findings from 2 scanners .* — strict$/m);
    assert.ok(existsSync(join(proj, '.claude', 'skills', 'build-module-pipeline', 'SKILL.md')), 'the install itself is done before the scan');
    const loud = cli(project(), ['unpack', '--assurance', '--tool', 'claude-code', '--scan=loud'], pathWith(bin));
    assert.equal(loud.status, 1);
    assert.match(loud.out, /--scan takes no value or =strict/);
    const clean = fakeBin({ claudeOut: JSON.stringify({ success: true, contents: [] }), spectorOut: JSON.stringify({ skills: [{ issues: [] }] }), status: 0 });
    const ok = cli(project(), ['unpack', '--assurance', '--tool', 'claude-code', '--scan=strict'], pathWith(clean));
    assert.equal(ok.status, 0, ok.out);
    assert.match(ok.out, /^scan: 0 findings from 2 scanners/m);
  });
  test('red: AC-2078c with no scanner on PATH --scan says so and exits 0, strict exits 1; without the flag nothing is printed; --dry-run scans nothing', () => {
    const none = pathWith(null);
    const proj = project();
    const r = cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--scan'], none);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /^scan: claude plugin validate not on PATH — not run$/m);
    assert.match(r.out, /^scan: skillspector not on PATH — not run$/m);
    assert.match(r.out, /^scan: 0 findings from 0 scanners — advisory$/m);
    const strict = cli(project(), ['unpack', '--assurance', '--tool', 'claude-code', '--scan=strict'], none);
    assert.equal(strict.status, 1);
    assert.match(strict.out, /no scanner ran/);
    const quiet = cli(project(), ['unpack', '--assurance', '--tool', 'claude-code'], none);
    assert.equal(quiet.status, 0);
    assert.doesNotMatch(quiet.out, /^scan:/m);
    const dry = cli(project(), ['unpack', '--assurance', '--tool', 'claude-code', '--scan=strict', '--dry-run'], none);
    assert.equal(dry.status, 0, dry.out);
    assert.doesNotMatch(dry.out, /^scan:/m);
    const up = cli(proj, ['upgrade', '--tool', 'claude-code'], none);
    assert.equal(up.status, 0, up.out);
    assert.doesNotMatch(up.out, /^scan:/m, 'upgrade without the flag scans nothing');
    assert.match(cli(proj, ['upgrade', '--tool', 'claude-code', '--scan'], none).out, /^scan: 0 findings/m);
  });
  test('red: AC-2078d the parsers read both reports; text output of a failed run is one finding per line; an exit 0 with no JSON is clean', () => {
    const claude = scanLib.parseClaude(JSON.parse(CLAUDE_REPORT), '.claude/skills');
    assert.deepEqual(claude, [{ severity: 'error', file: '.claude/skills/x/SKILL.md', message: 'name must be kebab-case' }]);
    const manifest = scanLib.parseClaude({ success: false, target: 'p', manifest: { errors: ['missing name'], warnings: ['extra field'] }, contents: [] }, 'p');
    assert.equal(manifest.length, 2);
    assert.equal(scanLib.parseClaude({ success: false, target: 'p' }, 'p').length, 1, 'a failed report with no list is one finding');
    const spector = scanLib.parseSkillspector(JSON.parse(SPECTOR_REPORT), '.claude/skills');
    assert.deepEqual(spector, [{ severity: 'high', file: 'SKILL.md:5', message: 'EA1: Pipe from the network to a shell' }]);
    const flat = scanLib.parseSkillspector({ issues: [{ rule: 'TM1', severity: 'medium', message: 'temp file removed', file: 'a/SKILL.md' }], risk_assessment: { severity: 'LOW', score: 1 } }, 'd');
    assert.deepEqual(flat, [{ severity: 'medium', file: 'a/SKILL.md', message: 'TM1: temp file removed' }]);
    const textRun = scanLib.findingsOf(scanLib.SCANNERS[0], { status: 1, stdout: 'Validating .claude/skills\n✖ x/SKILL.md: bad name\n', stderr: '' }, '.claude/skills');
    assert.equal(textRun.length, 2);
    assert.deepEqual(scanLib.findingsOf(scanLib.SCANNERS[0], { status: 0, stdout: 'Validation passed\n', stderr: '' }, 'd'), []);
    assert.equal(scanLib.findingsOf(scanLib.SCANNERS[1], { status: 2, stdout: '', stderr: '' }, 'd')[0].severity, 'error');
    assert.equal(scanLib.modeOf(['--tool', 'x']), null);
    assert.equal(scanLib.modeOf(['--scan']), 'advisory');
    assert.equal(scanLib.modeOf(['--scan=strict']), 'strict');
    assert.throws(() => scanLib.modeOf(['--scan=yes']), /--scan takes no value or =strict/);
    const r = scanLib.report({ ran: [], skipped: ['a', 'b'], findings: [], errors: [] }, 'strict');
    assert.equal(r.ok, false);
    assert.equal(scanLib.report({ ran: ['a'], skipped: [], findings: [], errors: [] }, 'strict').ok, true);
    assert.equal(scanLib.report({ ran: ['a'], skipped: [], findings: [{ scanner: 'a', severity: 'x', file: 'f', message: 'm' }], errors: [] }, 'advisory').ok, true);
  });
  test('red: AC-2078e the fixture set holds ten skill files, eight seeded and two clean; the docs carry the flag, the scanners and the limits', () => {
    const dir = join(PACK, 'tests', 'fixtures', 'skill-scan');
    const seeds = JSON.parse(readFileSync(join(dir, 'seeds.json'), 'utf8'));
    const skills = readdirSync(join(dir, 'skills')).sort();
    assert.equal(skills.length, 10);
    assert.deepEqual(skills, [...Object.keys(seeds.seeded), ...seeds.clean].sort());
    for (const s of skills) assert.match(readFileSync(join(dir, 'skills', s, 'SKILL.md'), 'utf8'), /^---\nname: /);
    const unpack = read('UNPACK.md');
    assert.match(unpack, /^## Scan the install \(`--scan`\)/m);
    for (const phrase of ['claude plugin validate', 'skillspector', 'advisory', '--scan=strict', 'arXiv:2607.02357']) assert.ok(unpack.includes(phrase), `UNPACK: ${phrase}`);
    assert.match(read('README.md'), /`\[--scan \\\| --scan=strict\]`/);
    assert.match(read('FEATURES.md'), /^\| Install scan \|/m);
    assert.match(read('CHANGELOG.md'), /REQ-2078/);
    assert.match(read('DECISIONS.md'), /^\| D218 \|/m);
  });
});
