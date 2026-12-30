/**
 * REQ-2062 to REQ-2064 — the fix round after fifth-01 (specs/pipeline-smart-3.spec.md): the brief verbatim and the
 * unattended hint set aside, the ADDITIVE playbook on the smart install, bite-check per test case and the derived
 * test command. Measurement: EXPERIMENTS §31.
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
const bite = require('../scripts/lib/bite-check.cjs');
const gate = require('../hooks/claude-code/handback-gate.cjs');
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
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
};
const git = (cwd, ...args) => sh(cwd, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args]);
const write = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
const sizeTask = (cwd, args) => sh(cwd, process.execPath, [join(PACK, 'scripts', 'size-task.mjs'), ...args]);
const biteCheck = (cwd, args) => sh(cwd, process.execPath, [join(PACK, 'scripts', 'bite-check.mjs'), ...args]);
const CMD = `${process.execPath} --test {files}`;

const ROUTER = read('skills/smart/build-module-pipeline.md');
const FULL = read('skills/build-module-pipeline.md');
const ADDITIVE = read('skills/references/track-additive.md');
const FIX = read('skills/references/track-fix.md');
const SMALL = read('skills/references/track-small.md');
const MEDIUM = read('skills/references/track-medium.md');

const FINDINGS = [
  'An external review returned four findings. Each one was reproduced against a running instance. Close all four so that the expected behaviour below holds.',
  '**Finding 1: a read-only key can change a note.** A viewer renamed a note in `src/modules/notes`. Expected: a viewer is refused with 403.',
  '**Finding 2: the secret leaks.** The webhook entity in `src/modules/webhooks` carries its secret. Expected: no reply carries it.',
  '**Finding 3: no rate limit.** Expected: the limiter counts failed auth.',
  '**Finding 4: an undocumented route.** Expected: the OpenAPI document lists it.',
].join('\n\n');

/** A repository shaped like the ledger bed. */
function bed() {
  const root = tmp('kit-smart3-bed-');
  for (const d of ['src/modules/notes', 'src/modules/webhooks', 'src/core', 'test']) mkdirSync(join(root, d), { recursive: true });
  return root;
}

/** A git repository with one source file and one committed test; returns its root. */
function repo() {
  const root = tmp('kit-smart3-bite-');
  git(root, 'init', '-q');
  write(root, 'src.mjs', 'export const one = () => 1;\n');
  write(root, 't/base.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('one is one', () => assert.equal(one(), 1));\n");
  git(root, 'add', 'src.mjs', 't/base.test.mjs');
  git(root, 'commit', '-q', '-m', 'base');
  return root;
}

describe('REQ-2062 — the brief verbatim; an unattended hint is set aside when the brief carries evidence', () => {
  test('red: AC-2062a Human: none with the orchestrator\'s own FULL hint on a finding list reads FIX, the hint set aside', () => {
    const r = sizer.size(`Human: none\nSize hint: full\n\n${FINDINGS}`, { repo: bed() });
    assert.equal(r.track, 'FIX');
    assert.match(r.reason, /the Size hint: line says FULL, set aside: Human: none and the brief carries its own evidence$/);
    assert.match(r.trackLine, /^Track: FIX — 4 enumerated findings.*; hint FULL set aside$/);
    assert.equal(r.hintSetAside, true);
    assert.equal(r.load, 'references/track-fix.md');
    assert.equal(r.exit, 4);
  });
  test('red: AC-2062b the hint stands with no evidence, with a human available, and without a Human line', () => {
    const none = sizer.size('Human: none\nSize hint: FULL\n\nMake the report nicer.');
    assert.equal(none.track, 'FULL');
    assert.equal(none.hintSetAside, false);
    assert.equal(sizer.size(`Human: available\nSize hint: FULL\n\n${FINDINGS}`).track, 'FULL');
    assert.equal(sizer.size('Size hint: ADDITIVE\nsrc/report/a.ts').track, 'ADDITIVE');
  });
  test('red: AC-2062c Track: MEDIUM unattended with one named file is SMALL, exit 0; the floor holds', () => {
    const r = sizeTask(PACK, ['--text', '> **Human:** `none`\n> **Track:** MEDIUM\n\nFix src/report/sum.ts', '--no-repo']);
    assert.equal(r.status, 0, r.out);
    assert.match(r.stdout, /^SIZE: SMALL — 1 source file named in report, no addition, no dependency; the Track: line says MEDIUM, set aside: Human: none and the brief carries its own evidence$/m);
    assert.match(r.stdout, /^load: references\/track-small\.md$/m);
    const j = JSON.parse(sizeTask(PACK, ['--text', 'Human: none\nSize hint: FULL\n\nChange src/report/a.ts', '--no-repo', '--json']).stdout);
    assert.equal(j.hintSetAside, true);
    assert.equal(j.hint, 'FULL');
    assert.match(j.trackLine, /hint FULL set aside$/);
  });
  test('red: AC-2062d the router writes the task whole, with the task\'s own hint or none', () => {
    for (const must of ['heredoc', '**verbatim** and whole', 'never a summary', 'Size hint: <the task\'s own hint, else none>', 'REQ-2062']) {
      assert.ok(ROUTER.includes(must), `the router lacks "${must}"`);
    }
    assert.match(ROUTER, /a hint is set\s+aside when the brief carries evidence/);
  });
});

describe('REQ-2063 — the ADDITIVE playbook on the smart install', () => {
  test('red: AC-2063a track-additive.md holds the steps and stays under 8 KB', () => {
    assert.ok(Buffer.byteLength(ADDITIVE) < 10 * 1024, `${Buffer.byteLength(ADDITIVE)} bytes (10 KB since pipeline-smart-4 AM-29)`);
    for (const must of ['the brief is the plan', 'none (ADDITIVE)', '**only** when the brief leaves a decision about\nwhat to build open', 'bite-check.mjs --since <base>', 'test-edit-check', 'track-check', '`WEAK:` line is a refusal', 'tests added:', 'security-auditor', 'invariant-auditor', 'standards-auditor', 'vuln-auditor', 'domain not touched', 'orchestrator verdict', 'MERGE-READY', 'none (ADDITIVE: no human-only change)', 'Track: ADDITIVE — 2 modules named', 'A new bounded context is FULL: read `full-pipeline.md` instead', 'REQ-2063']) {
      assert.ok(ADDITIVE.includes(must), `track-additive.md lacks "${must}"`);
    }
    assert.match(ADDITIVE, /one test case/, 'the WEAK rule names the test case');
  });
  test('red: AC-2063b the router, the skill, the sizer, the personas and both installs point at it; the default skill does not', () => {
    assert.match(ROUTER, /\| `ADDITIVE` \| \[`references\/track-additive\.md`\]\(references\/track-additive\.md\)/);
    assert.match(ROUTER, /\| `SOLO`, `SMALL` \| [^\n]*\| `references\/track-additive\.md` as ADDITIVE/);
    assert.match(ROUTER, /\| `FULL`, `PLATFORM`, `RULINGS` \| `full-pipeline\.md`/);
    assert.match(FULL, /references\/track-additive\.md/);
    assert.match(FULL, /\| \*\*ADDITIVE\*\* \| a new field or operation on an existing module \| all of them/);
    assert.equal(sizer.LOAD.ADDITIVE, 'references/track-additive.md');
    const r = sizeTask(PACK, ['--text', 'Track: ADDITIVE', '--no-repo']);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^load: references\/track-additive\.md$/m);
    assert.equal(sizer.size('Track: FULL').load, 'full-pipeline.md');
    for (const persona of ['agents/module-builder.md', 'agents/module-tester.md', 'agents/module-reviewer.md']) assert.match(read(persona), /none \(ADDITIVE\)/, persona);
    for (const flag of [['--smart'], ['--no-smart']]) {
      const proj = tmp('kit-smart3-install-');
      copyKit(join(proj, 'builder'));
      const u = sh(proj, process.execPath, ['builder/cli.js', 'unpack', '--assurance', '--tool', 'claude-code', ...flag]);
      assert.equal(u.status, 0, u.out);
      assert.ok(existsSync(join(proj, '.claude/skills/build-module-pipeline/references/track-additive.md')), `${flag.join(' ') || 'default'}: the playbook installs`);
      const skill = readFileSync(join(proj, '.claude/skills/build-module-pipeline/SKILL.md'), 'utf8');
      if (flag[0] === '--smart') assert.match(skill, /\| `ADDITIVE` \| \[`references\/track-additive\.md`\]/);
      else assert.doesNotMatch(skill, /\| `ADDITIVE` \| \[`references\/track-additive\.md`\]/, 'the full skill (--no-smart) keeps the full playbook on ADDITIVE');
    }
  });
});

describe('REQ-2064 — bite-check per test case and the derived test command', () => {
  test('red: AC-2064a tapCommand adds the TAP reporter to a node test command only', () => {
    assert.equal(bite.tapCommand('node --test {files}'), 'node --test --test-reporter=tap {files}');
    assert.equal(bite.tapCommand('node --import tsx --test --test-reporter=spec {files}'), 'node --import tsx --test --test-reporter=spec {files}');
    assert.equal(bite.tapCommand('vitest run {files}'), 'vitest run {files}');
    assert.equal(bite.tapCommand('npm test'), 'npm test');
  });
  test('red: AC-2064b parseTap reads cases, flags a parent and drops a skipped case; prose is null', () => {
    const tap = ['TAP version 13', '# Subtest: a', 'ok 1 - a', '# Subtest: b', '    # Subtest: b1', '    ok 1 - b1', '    not ok 2 - b2', '    1..2', 'not ok 2 - b', 'ok 3 - c # SKIP', '1..3'].join('\n');
    assert.deepEqual(bite.parseTap(tap), [
      { name: 'a', ok: true, parent: false },
      { name: 'b1', ok: true, parent: false },
      { name: 'b2', ok: false, parent: false },
      { name: 'b', ok: false, parent: true },
    ]);
    assert.equal(bite.parseTap('1 passing\n1 failing\n'), null);
    assert.equal(bite.parseTap(''), null);
  });
  test('red: AC-2064c an added file with one biting case and one passing case names the passing case as WEAK, exit 1', () => {
    const root = repo();
    write(root, 't/mixed.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('bites', () => assert.equal(one(), 2)); test('passes already', () => assert.equal(one(), 1));\n");
    const r = biteCheck(root, ['--since', 'HEAD', '--command', CMD]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /^WEAK: t\/mixed\.test\.mjs › passes already passes at HEAD$/m);
    assert.match(r.out, /^BITE: 1 test file\(s\) fail at HEAD; WEAK: 1$/m);
    const j = JSON.parse(biteCheck(root, ['--since', 'HEAD', '--command', CMD, '--json']).stdout);
    assert.deepEqual(j.weak, []);
    assert.deepEqual(j.bite, ['t/mixed.test.mjs']);
    assert.deepEqual(j.weakCases, [{ file: 't/mixed.test.mjs', name: 'passes already' }]);
    assert.deepEqual(j.cases, { 't/mixed.test.mjs': { total: 2, weak: 1 } });
  });
  test('red: AC-2064d a modified file keeps its old passing case; only a new passing case is WEAK', () => {
    const root = repo();
    write(root, 't/base.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('one is one', () => assert.equal(one(), 1)); test('one is two', () => assert.equal(one(), 2));\n");
    const r = biteCheck(root, ['--since', 'HEAD', '--command', CMD]);
    assert.equal(r.status, 0, r.out);
    assert.doesNotMatch(r.out, /WEAK/);
    assert.match(r.out, /^BITE: 1 test file\(s\) fail at HEAD$/m);
    write(root, 't/base.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('one is one', () => assert.equal(one(), 1)); test('one is two', () => assert.equal(one(), 2)); test('also true', () => assert.equal(1, 1));\n");
    const r2 = biteCheck(root, ['--since', 'HEAD', '--command', CMD]);
    assert.equal(r2.status, 1, r2.out);
    assert.match(r2.out, /^WEAK: t\/base\.test\.mjs › also true passes at HEAD$/m);
  });
  test('red: AC-2064e output that is not TAP keeps the per-file reading', () => {
    const root = repo();
    write(root, 't/plain.test.mjs', "import test from 'node:test'; test('x', () => { throw new Error('no'); });\n");
    const spawn = () => ({ status: 1, stdout: '1 failing\n', stderr: '' });
    const r = bite.check({ root, since: 'HEAD', command: 'whatever {files}', spawn });
    assert.equal(r.ok, true);
    assert.deepEqual(r.bite, ['t/plain.test.mjs']);
    assert.deepEqual(r.weakCases, []);
    assert.deepEqual(r.cases, {});
    assert.equal(bite.exitCode(r), 0);
  });
  test('red: AC-2064f without --command and commands.affected the command is derived from a node --test script', () => {
    assert.equal(bite.commandFromScript("node --import tsx --no-warnings=ExperimentalWarning --test 'test/**/*.test.ts'"), 'node --import tsx --no-warnings=ExperimentalWarning --test {files}');
    assert.equal(bite.commandFromScript('node --test --test-name-pattern x test/unit/*.mjs'), 'node --test --test-name-pattern x {files}');
    assert.equal(bite.commandFromScript('node --test "t/**/*.test.mjs" lib/x.test.mjs'), 'node --test {files}');
    assert.equal(bite.commandFromScript('vitest run'), null);
    assert.equal(bite.commandFromScript('npm test # all'), null);
    assert.equal(bite.commandFromScript(''), null);
    const root = repo();
    write(root, 'package.json', JSON.stringify({ name: 'x', type: 'module', scripts: { test: `${process.execPath} --test 't/**/*.test.mjs'` } }));
    write(root, 't/b.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; test('weak', () => assert.equal(1, 1));\n");
    const r = biteCheck(root, ['--since', 'HEAD']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.stderr, /^bite-check: command derived from package\.json test script: .* --test \{files\}$/m);
    assert.match(r.out, /^WEAK: t\/b\.test\.mjs passes at HEAD$/m);
    write(root, 'package.json', JSON.stringify({ name: 'x', scripts: { test: 'vitest run' } }));
    const r2 = biteCheck(root, ['--since', 'HEAD']);
    assert.equal(r2.status, 2);
    assert.match(r2.out, /^bite-check: not configured/m);
    const template = read('PIPELINE_PROFILE.template.md');
    const filled = template.replace(/"tier":\s*"<command with \{tier\}[^"]*"/, `"tier": ${JSON.stringify(`${process.execPath} --test {tier}`)}`).replace(/"tiers":\s*\[[^\]]*\]/, '"tiers": ["t/**/*.test.mjs"]');
    assert.notEqual(filled, template);
    writeFileSync(join(root, 'PIPELINE_PROFILE.md'), filled);
    const r3 = biteCheck(root, ['--since', 'HEAD']);
    assert.equal(r3.status, 1, r3.out);
    assert.match(r3.stderr, /^bite-check: command derived from commands\.tier: .* --test \{files\}$/m);
  });
  test('red: AC-2064g the gate reads the case shape; every playbook calls a WEAK line a refusal', () => {
    assert.match('WEAK: test/a.test.ts › refuses a viewer passes at abc123', gate.WEAK_LINE);
    assert.match('WEAK: test/a.test.ts passes at abc123', gate.WEAK_LINE);
    assert.doesNotMatch('the WEAK: lines are fixed', gate.WEAK_LINE);
    for (const [name, text] of [['track-small.md', SMALL], ['track-medium.md', MEDIUM], ['track-fix.md', FIX], ['track-additive.md', ADDITIVE]]) assert.match(text, /`WEAK:` line[^\n]*refusal/, name);
    assert.match(ROUTER, /one test case passing at the base/);
  });
});
