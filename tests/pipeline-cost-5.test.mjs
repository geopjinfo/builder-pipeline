/**
 * REQ-2040 to REQ-2046 — the prefix measure, the lean install, session builds, explorers, the hand-back gate and the
 * loop runner's host stops (specs/pipeline-cost-5.spec.md). Measurement: EXPERIMENTS §29 (fourth-01).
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
const profile = require('../scripts/lib/profile.cjs');
const toolGroups = require('../scripts/lib/tool-groups.cjs');
const gate = require('../hooks/claude-code/handback-gate.cjs');
const prefix = require('../scripts/lib/prefix-check.cjs');
const claude = require('../scripts/lib/orch-worker-claude-code.cjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const tmp = (p) => {
  const d = mkdtempSync(join(tmpdir(), p));
  made.push(d);
  return d;
};
const write = (dir, rel, text) => {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
};
const env = { ...process.env, BUILDER_NO_BASH_CAP: '1' };
const sh = (cwd, cmd, args) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
};
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
function project() {
  const proj = tmp('kit-cost5-');
  copyKit(join(proj, 'builder'));
  return proj;
}
const cli = (proj, args) => sh(proj, process.execPath, ['builder/cli.js', ...args]);
const run = (proj, name, args) => sh(proj, process.execPath, [`builder/scripts/${name}.mjs`, ...args]);
const ok = (r) => { assert.equal(r.status, 0, r.out); return r.out; };
const has = (proj, rel) => existsSync(join(proj, ...rel.split('/')));
const lock = (proj) => JSON.parse(readFileSync(join(proj, 'builder.lock.json'), 'utf8'));
const MARKER = '<!-- builder-kit:pipeline -->';
const MARKER_END = '<!-- /builder-kit:pipeline -->';
/** The lines between the kit markers of the pointer file. */
const blockLines = (proj) => {
  const text = readFileSync(join(proj, 'CLAUDE.md'), 'utf8');
  const a = text.indexOf(MARKER);
  const b = text.indexOf(MARKER_END);
  assert.ok(a !== -1 && b > a, 'no pointer block');
  return text.slice(a + MARKER.length, b).split('\n').filter((l) => l.trim() !== '');
};
const withFeatures = (features) => profile.merge(profile.DEFAULTS, { features });

describe('REQ-2040 — prefix-check measures what a session loads', () => {
  const proj = project();
  ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code']));
  test('red: AC-2040a four groups and one PREFIX line with bytes and ~tokens, exit 0', () => {
    const r = run(proj, 'prefix-check', []);
    assert.equal(r.status, 0, r.out);
    for (const g of ['session', 'skill', 'references', 'seats']) assert.match(r.out, new RegExp(`^${g}\\b`, 'm'), `no ${g} group`);
    assert.match(r.out, /^PREFIX: \d+ bytes \(~\d+ tokens\)$/m);
  });
  test('red: AC-2040b --max-kb 1 exits 1; --max-kb 10000 exits 0', () => {
    assert.equal(run(proj, 'prefix-check', ['--max-kb', '1']).status, 1);
    assert.equal(run(proj, 'prefix-check', ['--max-kb', '10000']).status, 0);
  });
  test('red: AC-2040c --json carries the groups, prefixBytes and prefixTokens', () => {
    const j = JSON.parse(run(proj, 'prefix-check', ['--json']).stdout);
    for (const g of ['session', 'skill', 'references', 'seats']) assert.ok(j.groups[g] && typeof j.groups[g].bytes === 'number', g);
    assert.equal(j.prefixBytes, j.groups.session.bytes + j.groups.skill.bytes);
    assert.equal(j.prefixTokens, Math.ceil(j.prefixBytes / 4));
    assert.ok(j.groups.seats.files.length >= 5, 'the seats group lists the agent files');
    assert.ok(j.groups.session.bytes > 0 && j.groups.skill.bytes > 0);
  });
  test('red: AC-2040d an empty folder: no kit install, exit 2', () => {
    const empty = tmp('kit-cost5-empty-');
    const r = sh(empty, process.execPath, [join(PACK, 'scripts', 'prefix-check.mjs')]);
    assert.equal(r.status, 2);
    assert.match(r.out, /prefix-check: no kit install for claude-code/);
  });
  test('red: AC-2040e prefix-check is in the pipeline group, and the lib measures without a CLI', () => {
    assert.equal(toolGroups.groupOf('scripts/prefix-check.mjs'), 'pipeline');
    assert.equal(toolGroups.groupOf('scripts/lib/prefix-check.cjs'), 'pipeline');
    const m = prefix.measure({ root: proj, tool: 'claude-code' });
    assert.equal(m.ok, true);
    assert.equal(m.prefixBytes, m.groups.session.bytes + m.groups.skill.bytes);
  });
});

describe('REQ-2041, REQ-2042 — the lean install', () => {
  test('red: AC-2041a unpack --lean: the pipeline group, lean: true, the lean block', () => {
    const proj = project();
    const out = ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--lean']));
    assert.match(out, /lean: pipeline group \+ short pointer block/);
    assert.equal(lock(proj).install.lean, true);
    assert.deepEqual(lock(proj).install.toolGroups, ['pipeline']);
    assert.equal(has(proj, '.claude/agents/module-reviewer.md'), false, 'the audit group is not installed');
    assert.equal(has(proj, '.claude/agents/module-builder.md'), true);
    assert.equal(has(proj, '.claude/skills/build-module-pipeline/SKILL.md'), true);
    const lines = blockLines(proj);
    assert.ok(lines.length <= 12, `${lines.length} lines between the markers`);
    const block = lines.join('\n');
    for (const must of ['PIPELINE_PROFILE.md', 'build-module-pipeline', '.claude/agents/', 'features', 'Co-Authored-By', 'DISCOVERY.md']) assert.ok(block.includes(must), `the lean block lacks ${must}`);
    for (const none of ['caveman', 'graphify', 'status-and-next']) assert.ok(!block.includes(none), `the lean block names ${none}`);
  });
  test('red: AC-2041b upgrade repeats the lean install without the flag', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--lean']));
    const out = ok(cli(proj, ['upgrade', '--tool', 'claude-code']));
    assert.match(out, /lean: pipeline group \+ short pointer block/);
    assert.ok(blockLines(proj).length <= 12);
    assert.equal(lock(proj).install.lean, true);
  });
  test('red: AC-2041c upgrade --no-lean --force returns to the full block', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--lean']));
    const out = ok(cli(proj, ['upgrade', '--tool', 'claude-code', '--no-lean', '--force']));
    assert.doesNotMatch(out, /lean: pipeline group/);
    assert.ok(blockLines(proj).length > 12);
    assert.equal(lock(proj).install.lean, false);
  });
  test('red: AC-2041d --lean beside --tools: the named groups, the short block', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--lean', '--tools', 'pipeline,audit']));
    assert.deepEqual(lock(proj).install.toolGroups, ['audit', 'pipeline']);
    assert.equal(lock(proj).install.lean, true);
    assert.equal(has(proj, '.claude/agents/module-reviewer.md'), true);
    assert.ok(blockLines(proj).length <= 12);
  });
  test('red: AC-2041 the dry run prints the lean line and writes nothing', () => {
    const proj = project();
    const out = ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--lean', '--dry-run']));
    assert.match(out, /lean: pipeline group \+ short pointer block/);
    assert.equal(has(proj, 'CLAUDE.md'), false);
  });
  test('red: AC-2042b the full install keeps the full block, which names the utility skills', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code']));
    const lines = blockLines(proj);
    assert.ok(lines.length > 12);
    assert.match(lines.join('\n'), /status-and-next/);
    assert.equal(lock(proj).install.lean, false);
  });
});

describe('REQ-2043 — session builds (experimental-off)', () => {
  test('red: AC-2043a the key is experimental-off, experiment §29', () => {
    const f = profile.FEATURES.sessionBuilds;
    assert.ok(f, 'no sessionBuilds key');
    assert.equal(f.defaults.state, 'experimental-off');
    assert.equal(f.experiment, '§29');
    assert.match(read('PIPELINE_PROFILE.template.md'), /"sessionBuilds":\s*\{ "state": "experimental-off" \}/);
  });
  test('red: AC-2043b the skill and the sizing reference name the key, the red test, no builder below ADDITIVE, the builder on FIX, ADDITIVE and FULL, rule 1', () => {
    const skill = read('skills/build-module-pipeline.md');
    const sizing = read('skills/references/sizing.md');
    for (const text of [skill, sizing]) {
      assert.match(text, /features\.sessionBuilds/);
      assert.match(text, /red test first/i);
    }
    assert.match(sizing, /no `module-builder` dispatch below ADDITIVE|no builder dispatch below ADDITIVE|dispatches no builder below ADDITIVE/i);
    assert.match(sizing, /FIX, ADDITIVE and FULL/);
    assert.match(sizing, /rule 1 stands/i);
    assert.ok(skill.split('\n').length <= 420, 'the skill stays under 420 lines (AM-29)');
  });
  test('red: AC-2043c the "every run dispatches at least one seat" rule names its two exceptions', () => {
    const skill = read('skills/build-module-pipeline.md');
    const line = skill.split('\n').find((l) => l.includes('Every run dispatches at least one seat'));
    assert.ok(line, 'the rule is gone');
    assert.match(line, /features\.soloTrack/);
    assert.match(line, /features\.sessionBuilds/);
    assert.match(line, /two exceptions/);
  });
});

describe('REQ-2044 — explorers (experimental-off)', () => {
  test('red: AC-2044a the key is experimental-off with maxExplorers 4, experiment §29', () => {
    const f = profile.FEATURES.explorers;
    assert.ok(f, 'no explorers key');
    assert.equal(f.defaults.state, 'experimental-off');
    assert.equal(f.defaults.maxExplorers, 4);
    assert.equal(f.experiment, '§29');
    assert.match(read('PIPELINE_PROFILE.template.md'), /"explorers":\s*\{ "state": "experimental-off", "maxExplorers": 4 \}/);
  });
  test('red: AC-2044b the persona: read-only, tier low, 40 lines, file:line, no code', () => {
    const md = read('agents/experimental/module-explorer.md');
    assert.match(md, /^name: module-explorer$/m);
    assert.match(md, /^capabilities: read-only\b/m);
    assert.match(md, /^tier: low\b/m);
    assert.match(md, /40 lines/);
    assert.match(md, /file:line/);
    assert.match(md, /no code/i);
  });
  test('red: AC-2044c the persona installs with --experimental only, on the low tier model', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code']));
    assert.equal(has(proj, '.claude/agents/module-explorer.md'), false);
    const exp = project();
    ok(cli(exp, ['unpack', '--assurance', '--tool', 'claude-code', '--experimental']));
    assert.equal(has(exp, '.claude/agents/module-explorer.md'), true);
    assert.match(readFileSync(join(exp, '.claude/agents/module-explorer.md'), 'utf8'), /^model: haiku$/m);
  });
  test('red: AC-2044d the sizing reference says when explorers run', () => {
    const sizing = read('skills/references/sizing.md');
    assert.match(sizing, /features\.explorers/);
    assert.match(sizing, /maxExplorers/);
    assert.match(sizing, /one question/);
    assert.match(sizing, /before Phase 1/);
    assert.match(sizing, /never on SMALL or MEDIUM/);
    assert.match(read('skills/build-module-pipeline.md'), /features\.explorers/);
  });
  test('red: AC-2044e module-explorer is in the pipeline group', () => {
    assert.equal(toolGroups.groupOf('.claude/agents/module-explorer.md'), 'pipeline');
    assert.equal(toolGroups.groupOf('.builder/personas/experimental/module-explorer.md'), 'pipeline');
    assert.equal(toolGroups.PERSONAS['module-explorer'], 'pipeline');
  });
});

describe('REQ-2045 — the hand-back gate (SubagentStop, experimental-off)', () => {
  const on = withFeatures({ handbackGate: { state: 'experimental-on' } });
  const off = withFeatures({ handbackGate: { state: 'experimental-off' } });
  const full = ['files changed: 2 (unplanned: 0)', '  src/a.ts, test/a.test.ts', 'bite-check: BITE: 1 test file(s) fail at abc123', 'tests: unit 214/214 PASS', 'oracle keys used: none'].join('\n');
  const builder = (msg, extra = {}) => ({ hook_event_name: 'SubagentStop', agent_type: 'module-builder', stop_hook_active: false, last_assistant_message: msg, ...extra });
  test('red: the key is on (since D212) with seats [module-builder], experiment §29', () => {
    const f = profile.FEATURES.handbackGate;
    assert.ok(f, 'no handbackGate key');
    assert.equal(f.defaults.state, 'on');
    assert.deepEqual(f.defaults.seats, ['module-builder']);
    assert.equal(f.experiment, '§29');
    assert.match(read('PIPELINE_PROFILE.template.md'), /"handbackGate":\s*\{ "state": "on", "seats": \["module-builder"\], "refuseWeak": true \}/);
  });
  test('red: AC-2045a the three lines present: passes', () => {
    assert.deepEqual(gate.decide(builder(full), on), { block: false });
  });
  test('red: AC-2045b no bite-check line: blocked, the reason names REQ-2036 and bite-check', () => {
    const d = gate.decide(builder(full.split('\n').filter((l) => !/BITE/.test(l)).join('\n')), on);
    assert.equal(d.block, true);
    assert.match(d.reason, /REQ-2036/);
    assert.match(d.reason, /bite-check/);
    assert.doesNotMatch(d.reason, /files changed/);
  });
  test('red: AC-2045c no files changed and no test line: the reason names both', () => {
    const d = gate.decide(builder('bite-check: WEAK: test/a.test.ts passes at abc123\ndone.'), on);
    assert.equal(d.block, true);
    assert.match(d.reason, /files changed/);
    assert.match(d.reason, /test result/);
  });
  test('red: AC-2045c a WEAK line counts as the bite-check line; with refuseWeak false the orchestrator reads it (REQ-2059 refuses it by default)', () => {
    const weak = builder(full.replace(/BITE: [^\n]*/, 'WEAK: test/a.test.ts passes at abc123'));
    assert.equal(gate.decide(weak, withFeatures({ handbackGate: { state: 'experimental-on', refuseWeak: false } })).block, false);
    const d = gate.decide(weak, on);
    assert.equal(d.block, true);
    assert.match(d.reason, /REQ-2059/);
    assert.doesNotMatch(d.reason, /missing/);
  });
  test('red: AC-2045d another seat passes', () => {
    assert.equal(gate.decide(builder('done', { agent_type: 'module-tester' }), on).block, false);
    assert.equal(gate.decide(builder('done', { agent_type: 'module-planner' }), on).block, false);
  });
  test('red: AC-2045e stop_hook_active, the key off, no settings, no input: passes; the registry defaults are on (D212)', () => {
    assert.equal(gate.decide(builder('done', { stop_hook_active: true }), on).block, false);
    assert.equal(gate.decide(builder('done'), off).block, false);
    assert.equal(gate.decide(builder('done'), profile.DEFAULTS).block, true, 'on by default since D212');
    assert.equal(gate.decide(builder('done'), null).block, false);
    assert.equal(gate.decide(null, on).block, false);
  });
  test('red: AC-2045 the seats list is read from the key', () => {
    const custom = withFeatures({ handbackGate: { state: 'on', seats: ['module-tester'] } });
    assert.equal(gate.decide(builder('done', { agent_type: 'module-tester' }), custom).block, true);
    assert.equal(gate.decide(builder('done'), custom).block, false);
  });
  test('red: the hook as a process: block is a JSON decision on stdout, exit 0; a pass prints nothing', () => {
    const root = tmp('kit-cost5-hook-');
    copyKit(join(root, 'builder'));
    ok(cli(root, ['unpack', '--assurance', '--tool', 'claude-code']));
    const settings = readFileSync(join(root, 'PIPELINE_PROFILE.md'), 'utf8');
    writeFileSync(join(root, 'PIPELINE_PROFILE.md'), settings.replace(/"handbackGate":\s*\{ "state": "on"/, '"handbackGate": { "state": "experimental-on"'));
    sh(root, 'git', ['init', '-q']);
    sh(root, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '-A']);
    sh(root, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init']);
    const hook = join(root, '.claude', 'hooks', 'handback-gate.cjs');
    assert.ok(existsSync(hook), 'the hook is copied into .claude/hooks/');
    const call = (input) => spawnSync(process.execPath, [hook], { cwd: root, input: JSON.stringify(input), encoding: 'utf8', env: { ...env, CLAUDE_PROJECT_DIR: root } });
    const blocked = call(builder('done'));
    assert.equal(blocked.status, 0, blocked.stderr);
    const out = JSON.parse(blocked.stdout);
    assert.equal(out.decision, 'block');
    assert.match(out.reason, /REQ-2036/);
    const passed = call(builder(full));
    assert.equal(passed.status, 0);
    assert.equal(passed.stdout.trim(), '');
  });
  test('red: AC-2045f the settings block, the adapter doc, hooks/README and FEATURES.md carry the SubagentStop entry', () => {
    const settings = require('../adapters/lib/claude-code.cjs').hooksSettings();
    const entry = (settings.hooks.SubagentStop || []).find((g) => g.hooks.some((h) => /handback-gate\.cjs/.test(h.command)));
    assert.ok(entry, 'no SubagentStop entry');
    assert.equal(entry.matcher, 'module-builder');
    const doc = read('adapters/claude-code.md');
    assert.match(doc, /"SubagentStop"/);
    assert.match(doc, /handback-gate\.cjs/);
    assert.match(doc, /`handback-gate\.cjs` \| `SubagentStop`/);
    assert.match(read('hooks/README.md'), /claude-code\/handback-gate\.cjs/);
    assert.match(read('FEATURES.md'), /`handbackGate`/);
    for (const text of [doc, read('hooks/README.md')]) {
      assert.match(text, /files changed:/);
      assert.match(text, /BITE:|bite-check/);
    }
  });
});

describe('REQ-2046 — the loop runner names two host stops', () => {
  test('red: AC-2046a a result that says auto mode could not check an action, exit 1', () => {
    const result = { type: 'result', is_error: true, subtype: 'error', result: 'Claude Code stopped: auto mode could not check this action (Bash rm -rf). Run interactively to approve it.' };
    assert.equal(claude.hostStop(result, '', 1), 'STOPPED-UNCHECKED-ACTION');
  });
  test('red: AC-2046b stderr that says the session belongs to another account', () => {
    assert.equal(claude.hostStop(null, 'This session belongs to another account. Pass --allow-account-switch to continue it.', 1), 'STOPPED-ACCOUNT-SWITCH');
    assert.equal(claude.hostStop(null, 'Error: this session was started with a different API key', 1), 'STOPPED-ACCOUNT-SWITCH');
  });
  test('red: AC-2046c a plain failure, or a success, is null', () => {
    assert.equal(claude.hostStop({ type: 'result', is_error: true, result: 'API Error: 500 internal' }, 'something failed', 1), null);
    assert.equal(claude.hostStop({ type: 'result', is_error: false, subtype: 'success', result: 'auto mode could not check — said the task text' }, '', 0), null);
    assert.equal(claude.hostStop(null, '', 0), null);
  });
  test('red: the loop runner knows the host-stop reason and the pass row carries the name', () => {
    const loop = read('scripts/lib/board-loop.cjs');
    assert.match(loop, /hostStop\(/);
    assert.match(loop, /'host-stop'/);
    assert.match(read('CHANGELOG.md'), /STOPPED-UNCHECKED-ACTION/);
    assert.match(read('CHANGELOG.md'), /STOPPED-ACCOUNT-SWITCH/);
  });
  test('red: AC-2046d the adapter doc names CLAUDE_CONFIG_DIR, 2.1.347 and the account dir\'s own settings', () => {
    const doc = read('adapters/claude-code.md');
    assert.match(doc, /CLAUDE_CONFIG_DIR/);
    assert.match(doc, /2\.1\.347/);
    assert.match(doc, /STOPPED-UNCHECKED-ACTION/);
    assert.match(doc, /STOPPED-ACCOUNT-SWITCH/);
  });
});

describe('EXPERIMENTS §29 and the changelog', () => {
  test('red: §29 names the three keys, the lean install and fourth-01, with a not-yet-measured decision', () => {
    const md = read('EXPERIMENTS.md');
    const i = md.indexOf('## 29. ');
    assert.ok(i !== -1, 'no §29');
    const body = md.slice(i);
    for (const must of ['sessionBuilds', 'explorers', 'handbackGate', '--lean', 'prefix-check', 'fourth-01', 'E-lean', 'E-plan']) assert.ok(body.includes(must), `§29 lacks ${must}`);
    assert.match(body, /\*\*Decision \(\d{4}-\d{2}-\d{2}\)\.\*\* not yet measured/);
  });
  test('red: the changelog names the spec (the [Unreleased] section or the release that took it, 2.2.0)', () => {
    const md = read('CHANGELOG.md');
    const unreleased = md.slice(md.indexOf('## [Unreleased]'), md.indexOf('\n## [2.1.0]'));
    assert.match(unreleased, /pipeline-cost-5\.spec\.md/);
    assert.match(unreleased, /prefix-check/);
    assert.match(unreleased, /--lean/);
    assert.match(unreleased, /handback-gate\.cjs/);
  });
});
