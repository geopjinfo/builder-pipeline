/**
 * REQ-2074 and REQ-2077 — the Codex target stays a native target, and prefix-check prints the always-on figure apart
 * from the on-invoke skill (specs/codex-target.spec.md). Measurement for REQ-2074: the Codex batch of the 2.3.0 plan,
 * phase 3; REQ-2077 has none (the test holds the figures).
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
const FIXTURES = join(PACK, 'tests', 'fixtures', 'codex-pipeline');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const prefix = require('../scripts/lib/prefix-check.cjs');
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
const git = (cwd, ...args) => {
  const r = sh(cwd, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args]);
  assert.equal(r.status, 0, r.out);
  return r.stdout.trim();
};
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
/** A project with the kit copied in as builder/ (the folder layout), installed for `tool`. */
function install(tool) {
  const root = tmp('kit-codex-');
  copyKit(join(root, 'builder'));
  const r = sh(root, process.execPath, [join(root, 'builder', 'cli.js'), 'unpack', '--assurance', '--tool', tool]);
  assert.equal(r.status, 0, r.out);
  return { root, out: r.out };
}
const cli = (root, args) => sh(root, process.execPath, [join(root, 'builder', 'cli.js'), ...args]);
const script = (root, name, args) => sh(root, process.execPath, [join(root, 'builder', 'scripts', `${name}.mjs`), ...args]);
const CMD = `${process.execPath} --test {files}`;
const CODEX_SKILL = '.agents/skills/build-module-pipeline';
const CLAUDE_SKILL = '.claude/skills/build-module-pipeline';
const LEGACY = /legacy target|next major release/;

describe('REQ-2074 — the Codex target is a native target', () => {
  const codex = install('codex');
  test('red: AC-2074a unpack --tool codex installs and prints no legacy line', () => {
    assert.ok(existsSync(join(codex.root, '.codex/agents/module-planner.toml')));
    assert.doesNotMatch(codex.out, LEGACY);
  });
  test('red: AC-2074b doctor --tool codex prints no legacy line', () => {
    const r = cli(codex.root, ['doctor', '--tool', 'codex']);
    assert.equal(r.status, 0, r.out);
    assert.doesNotMatch(r.out, LEGACY);
  });
  test('red: AC-2074c the shipped text names three native targets and withdraws the promise', () => {
    for (const rel of ['README.md', 'FEATURES.md', 'UNPACK.md', 'adapters/codex.md', 'cli.js', 'cli/doctor.cjs']) {
      assert.doesNotMatch(read(rel), LEGACY, rel);
    }
    assert.match(read('README.md'), /The native targets are `claude-code`, `codex` and `antigravity`/);
    assert.match(read('adapters/codex.md'), /three native targets: `claude-code`, `codex` and `antigravity`/);
    for (const rel of ['CHANGELOG.md', 'EXPERIMENTS.md']) {
      const text = read(rel);
      for (const m of text.matchAll(/next major release/g)) {
        const around = text.slice(Math.max(0, m.index - 400), m.index + 400);
        assert.match(around, /withdrawn/i, `${rel}: a removal promise without its withdrawal near "${text.slice(m.index - 60, m.index + 20).replace(/\n/g, ' ')}"`);
      }
    }
    assert.match(read('CHANGELOG.md'), /## \[Unreleased\][\s\S]*REQ-2074/);
    assert.match(read('DECISIONS.md'), /^\| D214 \|/m);
  });
  test('red: AC-2074d the Codex pointer block carries the foreground rule and the hand-back rule', () => {
    const pointer = readFileSync(join(codex.root, 'AGENTS.md'), 'utf8');
    assert.equal(pointer.split('<!-- builder-kit:pipeline -->').length, 2, 'one pointer block');
    assert.match(pointer, /foreground/);
    assert.match(pointer, /never ends its turn while a seat runs/);
    assert.match(pointer, /handback-check/);
    assert.match(pointer, /refus\w+ is not a pass/);
    // the Claude Code block is held by hooks and keeps its shape
    const claude = install('claude-code');
    assert.doesNotMatch(readFileSync(join(claude.root, 'CLAUDE.md'), 'utf8'), /handback-check/);
  });
  test('red: AC-2074e the adapter says what the four hooks become on Codex', () => {
    const text = read('adapters/codex.md');
    for (const hook of ['foreground-guard', 'task-capture', 'handback-gate', 'report-gate']) assert.match(text, new RegExp(`^\\| .*\`${hook}\``, 'm'), hook);
  });
  test('red: AC-2074f the router, the full playbook and the FIX and ADDITIVE playbooks are the same bytes on both installs', () => {
    const claude = install('claude-code');
    for (const rel of ['SKILL.md', 'full-pipeline.md', 'references/track-fix.md', 'references/track-additive.md']) {
      const a = readFileSync(join(codex.root, CODEX_SKILL, rel), 'utf8');
      const b = readFileSync(join(claude.root, CLAUDE_SKILL, rel), 'utf8');
      assert.equal(a, b, rel);
    }
  });
  test('red: AC-2074g size-task reads the fixture briefs with the same exit codes on a Codex install', () => {
    const fix = script(codex.root, 'size-task', ['--brief', join(FIXTURES, 'fix-brief.md')]);
    assert.equal(fix.status, 4, fix.out);
    assert.match(fix.out, /^SIZE: FIX/m);
    assert.match(fix.out, /^load: references\/track-fix\.md$/m);
    const additive = script(codex.root, 'size-task', ['--brief', join(FIXTURES, 'additive-brief.md')]);
    assert.equal(additive.status, 1, additive.out);
    assert.match(additive.out, /^SIZE: ADDITIVE/m);
    assert.match(additive.out, /^load: references\/track-additive\.md$/m);
    assert.ok(existsSync(join(codex.root, CODEX_SKILL, 'references', 'track-fix.md')), 'the FIX playbook is installed for Codex');
  });
  test('red: AC-2074h handback-check reads clean then refused with the same exit codes on a Codex install', () => {
    const { root } = codex;
    git(root, 'init', '-q');
    write(root, '.gitignore', 'builder/\n');
    write(root, 'src.mjs', 'export const one = () => 1;\n');
    write(root, 't/base.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('one is one', () => assert.equal(one(), 1));\n");
    write(root, 'brief.md', readFileSync(join(FIXTURES, 'fix-brief.md'), 'utf8'));
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'base');
    const base = git(root, 'rev-parse', 'HEAD');
    write(root, 'src.mjs', 'export const one = () => 1;\nexport const renameNote = (k) => k === "viewer" ? 403 : 200;\nexport const listTransfers = (rows) => rows.sort((a, b) => a.rowId - b.rowId);\n');
    write(root, 't/new.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { renameNote } from '../src.mjs'; test('viewer refused', () => assert.equal(renameNote('viewer'), 403));\n");
    const clean = script(root, 'handback-check', ['--since', base, '--brief', 'brief.md', '--command', CMD]);
    assert.equal(clean.status, 0, clean.out);
    assert.match(clean.out, /^HANDBACK: clean$/m);
    write(root, 't/weak.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; test('also true', () => assert.equal(1, 1));\n");
    const refused = script(root, 'handback-check', ['--since', base, '--brief', 'brief.md', '--command', CMD]);
    assert.equal(refused.status, 1, refused.out);
    assert.match(refused.out, /^WEAK: t\/weak\.test\.mjs/m);
    assert.match(refused.out, /^HANDBACK: refused/m);
  });
  test('red: AC-2074i prefix-check --tool codex counts the .toml seats', () => {
    const r = script(codex.root, 'prefix-check', ['--tool', 'codex', '--json']);
    assert.equal(r.status, 0, r.out);
    const j = JSON.parse(r.stdout);
    assert.ok(j.groups.seats.files.length >= 5, `${j.groups.seats.files.length} seat files`);
    assert.ok(j.groups.seats.files.every((f) => /^\.codex\/agents\/[\w-]+\.toml$/.test(f.path)), JSON.stringify(j.groups.seats.files.map((f) => f.path)));
    assert.ok(j.groups.session.bytes > 0 && j.groups.skill.bytes > 0);
  });
});

describe('REQ-2077 — the always-on figure apart from the on-invoke skill', () => {
  const claude = install('claude-code');
  test('red: AC-2077a ALWAYS-ON and ON-INVOKE lines before PREFIX, and they add up', () => {
    const r = script(claude.root, 'prefix-check', []);
    assert.equal(r.status, 0, r.out);
    const always = r.out.match(/^ALWAYS-ON: (\d+) bytes \(~(\d+) tokens\)/m);
    const invoke = r.out.match(/^ON-INVOKE: (\d+) bytes \(~(\d+) tokens\)/m);
    const total = r.out.match(/^PREFIX: (\d+) bytes \(~(\d+) tokens\)$/m);
    assert.ok(always && invoke && total, r.out);
    assert.ok(r.out.indexOf('ALWAYS-ON:') < r.out.indexOf('ON-INVOKE:') && r.out.indexOf('ON-INVOKE:') < r.out.indexOf('PREFIX:'));
    assert.equal(Number(always[1]) + Number(invoke[1]), Number(total[1]));
    const session = r.out.match(/^session: (\d+) bytes/m);
    const skill = r.out.match(/^skill: (\d+) bytes/m);
    assert.equal(Number(always[1]), Number(session[1]));
    assert.equal(Number(invoke[1]), Number(skill[1]));
  });
  test('red: AC-2077b --json carries alwaysOn and onInvoke; the default pointer block is under 2,000 tokens', () => {
    const j = JSON.parse(script(claude.root, 'prefix-check', ['--json']).stdout);
    for (const k of ['alwaysOn', 'onInvoke']) {
      assert.equal(typeof j[k].bytes, 'number', k);
      assert.equal(typeof j[k].tokens, 'number', k);
    }
    assert.equal(j.alwaysOn.bytes, j.groups.session.bytes);
    assert.equal(j.onInvoke.bytes, j.groups.skill.bytes);
    assert.ok(j.alwaysOn.tokens < 2000, `the pointer block is ~${j.alwaysOn.tokens} tokens`);
    const m = prefix.measure({ root: claude.root, tool: 'claude-code' });
    assert.equal(m.alwaysOn.tokens, j.alwaysOn.tokens);
  });
  test('red: AC-2077c --max-always-on-tokens gates the always-on figure alone', () => {
    const over = script(claude.root, 'prefix-check', ['--max-always-on-tokens', '1']);
    assert.equal(over.status, 1, over.out);
    assert.match(over.out, /^OVER: the always-on figure is over 1 tokens/m);
    assert.equal(script(claude.root, 'prefix-check', ['--max-always-on-tokens', '2000']).status, 0);
    assert.equal(script(claude.root, 'prefix-check', ['--max-always-on-tokens', '2000', '--max-kb', '1']).status, 1, '--max-kb still gates the prefix');
    assert.equal(script(claude.root, 'prefix-check', ['--max-always-on-tokens', 'x']).status, 2);
  });
  test('red: AC-2077d the docs name the two figures and which one a comparison uses', () => {
    for (const rel of ['README.md', 'FEATURES.md', 'USAGE.md']) assert.match(read(rel), /ALWAYS-ON/, rel);
    const experiments = read('EXPERIMENTS.md');
    const s29 = experiments.slice(experiments.indexOf('## 29.'), experiments.indexOf('## 30.'));
    assert.match(s29, /ALWAYS-ON/);
    assert.match(s29, /REQ-2077/);
  });
});
