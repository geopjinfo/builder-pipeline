/**
 * D3 — installed as a package (node_modules/builder-pipeline), the board-render and instruction-lint hooks
 * looked for `<project>/scripts/lib`, which a package install never creates, so they were silent no-ops.
 *
 * The design: a hook never loads anything from node_modules (agent-writable, outside the project's history). unpack
 * copies the few scripts the hooks use next to them, `.claude/hooks/kit/` (mirroring scripts/): kit-owned, locked,
 * committed, and checked against HEAD like every project file. The folder layout keeps loading the project's scripts/.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const BOARD = join(PACK, 'tests', 'fixtures', 'board', 'tasks', 'sample.md');
const made = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

const git = (cwd, ...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8' });
const run = (cli, cwd, args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
const out = (r) => `${r.stdout}${r.stderr}`;
const HOOKS = ['.claude', 'hooks'];

function project(kitAt = 'node_modules/builder-pipeline') {
  const proj = mkdtempSync(join(tmpdir(), 'kit-hooks-'));
  made.push(proj);
  const kit = join(proj, ...kitAt.split('/'));
  mkdirSync(kit, { recursive: true });
  cpSync(PACK, kit, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
  return { proj, kit, cli: join(kit, 'cli.js') };
}

/** A committed project with the kit installed as a package (node_modules ignored, as npm projects do). */
function installed({ profile } = {}) {
  const p = project();
  git(p.proj, 'init', '-q');
  writeFileSync(join(p.proj, '.gitignore'), 'node_modules/\n');
  const u = run(p.cli, p.proj, ['unpack', '--assurance', '--tool', 'claude-code']);
  assert.equal(u.status, 0, out(u));
  if (profile) writeFileSync(join(p.proj, 'PIPELINE_PROFILE.md'), `# Profile\n\n\`\`\`json pipeline-settings\n${JSON.stringify({ schema: 2, ...profile })}\n\`\`\`\n`);
  git(p.proj, 'add', '-A');
  git(p.proj, 'commit', '-q', '-m', 'setup');
  return p;
}
const hook = (proj, file, input) =>
  spawnSync(process.execPath, [join(proj, ...HOOKS, file)], { cwd: proj, input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: proj } });
const staleBoard = (proj) => {
  copyFileSync(BOARD, join(proj, 'tasks', 'rooms.md'));
  mkdirSync(join(proj, '.pipeline', 'rooms'), { recursive: true });
  writeFileSync(join(proj, '.pipeline', 'rooms', 'run.jsonl'), `${JSON.stringify({ ts: new Date().toISOString(), kind: 'phase', phase: 'P1', status: 'start' })}\n`);
};
const LINT_ON = { features: { instructionLint: { state: 'on', files: ['CLAUDE.md'] } } };

describe('D3 — the hooks run committed copies beside them, never node_modules', () => {
  test('red: unpack vendors the hook scripts beside the hooks, kit-owned and locked', () => {
    const { proj } = installed();
    const lock = JSON.parse(readFileSync(join(proj, 'builder.lock.json'), 'utf8')).files;
    for (const rel of ['kit/lib/profile.cjs', 'kit/lib/board-freshness.cjs', 'kit/board-render.mjs', 'kit/instruction-lint.mjs']) {
      assert.ok(existsSync(join(proj, ...HOOKS, ...rel.split('/'))), rel);
      assert.match(lock[`.claude/hooks/${rel}`] || '', /^[0-9a-f]{64}$/, `${rel} is locked`);
    }
    assert.equal(lock.package, undefined);
  });

  test('red: with node_modules deleted after unpack, board-render renders a stale board', () => {
    const { proj } = installed();
    rmSync(join(proj, 'node_modules'), { recursive: true, force: true });
    staleBoard(proj);
    const r = hook(proj, 'board-render.cjs', { tool_name: 'Write', tool_input: { file_path: join(proj, 'tasks', 'rooms.md') } });
    assert.equal(r.status, 0);
    assert.doesNotMatch(r.stderr, /not found|not run/, r.stderr);
    assert.ok(existsSync(join(proj, 'tasks', 'rooms.html')), `the page was rendered: ${r.stderr}`);
  });

  test('red: with node_modules deleted, instruction-lint runs and blocks a dead path', () => {
    const { proj } = installed({ profile: LINT_ON });
    rmSync(join(proj, 'node_modules'), { recursive: true, force: true });
    writeFileSync(join(proj, 'CLAUDE.md'), `${readFileSync(join(proj, 'CLAUDE.md'), 'utf8')}\nRead \`docs/never-written.md\` first.\n`);
    git(proj, 'add', '-A');
    git(proj, 'commit', '-q', '-m', 'edit');
    const r = hook(proj, 'instruction-lint-on-edit.cjs', { tool_name: 'Edit', tool_input: { file_path: join(proj, 'CLAUDE.md') } });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /"decision":"block"/, r.stdout);
    assert.match(r.stdout, /never-written/);
  });

  test('red (I2): an old committed scripts/instruction-lint.mjs does not shadow the vendored one', () => {
    const { proj } = installed({ profile: LINT_ON });
    const instr = LINT_ON.features.instructionLint.files[0];
    mkdirSync(join(proj, 'scripts'), { recursive: true });
    writeFileSync(join(proj, 'scripts', 'instruction-lint.mjs'), 'process.exit(0);\n');
    writeFileSync(join(proj, instr), `${readFileSync(join(proj, instr), 'utf8')}\nRead \`docs/never-written.md\` first.\n`);
    git(proj, 'add', '-A');
    git(proj, 'commit', '-q', '-m', 'old copy + edit');
    const r = hook(proj, 'instruction-lint-on-edit.cjs', { tool_name: 'Edit', tool_input: { file_path: join(proj, instr) } });
    assert.match(r.stdout, /"decision":"block"/, r.stdout + r.stderr);
  });

  test('red: node_modules not installed (fresh clone) → the pointer block is not a dead path; "not configured", allowed', () => {
    const { proj } = installed({ profile: LINT_ON });
    rmSync(join(proj, 'node_modules'), { recursive: true, force: true });
    // The hook runs its vendored copy — there is no scripts/ copy in the package layout.
    assert.ok(existsSync(join(proj, ...HOOKS, 'kit', 'instruction-lint.mjs')));
    assert.ok(!existsSync(join(proj, 'scripts', 'instruction-lint.mjs')));
    assert.match(readFileSync(join(proj, 'CLAUDE.md'), 'utf8'), /node_modules\/builder-pipeline\//, 'the pointer cites the package');
    const r = hook(proj, 'instruction-lint-on-edit.cjs', { tool_name: 'Edit', tool_input: { file_path: join(proj, 'CLAUDE.md') } });
    assert.equal(r.status, 0);
    assert.doesNotMatch(r.stdout, /"decision":"block"/, r.stdout);
    assert.match(r.stdout, /not configured/, r.stdout);
    assert.match(r.stdout, /npm install/, r.stdout);
    // A real dead path beside it still blocks, and the uninstalled package is not reported as one.
    writeFileSync(join(proj, 'CLAUDE.md'), `${readFileSync(join(proj, 'CLAUDE.md'), 'utf8')}\nRead \`docs/never-written.md\` first.\n`);
    const dead = hook(proj, 'instruction-lint-on-edit.cjs', { tool_name: 'Edit', tool_input: { file_path: join(proj, 'CLAUDE.md') } });
    assert.match(dead.stdout, /"decision":"block"/, dead.stdout);
    assert.doesNotMatch(dead.stdout, /builder-pipeline\/[^`]*` does not exist/, dead.stdout);
  });

  test('red: no vendored copy → "not found", never a fallback into node_modules', () => {
    const { proj } = installed();
    rmSync(join(proj, ...HOOKS, 'kit'), { recursive: true, force: true });
    git(proj, 'add', '-A');
    git(proj, 'commit', '-q', '-m', 'drop kit');
    staleBoard(proj);
    const r = hook(proj, 'board-render.cjs', { tool_name: 'Write', tool_input: { file_path: join(proj, 'tasks', 'rooms.md') } });
    assert.match(r.stderr, /not run — .*not found/);
    assert.ok(!existsSync(join(proj, 'tasks', 'rooms.html')), 'nothing was rendered from node_modules');
  });

  test('red (I2): after a folder->package move the vendored copy wins over an old committed scripts/lib copy', () => {
    const { proj } = installed();
    const old = join(proj, 'scripts', 'lib', 'profile.cjs');
    mkdirSync(dirname(old), { recursive: true });
    writeFileSync(old, 'module.exports = { old: true };\n');
    git(proj, 'add', '-A');
    git(proj, 'commit', '-q', '-m', 'old folder-layout copy');
    const trust = require(join(proj, ...HOOKS, 'hook-trust.cjs'));
    const r = trust.locate(proj, join(proj, ...HOOKS), join('lib', 'profile.cjs'));
    assert.equal(r.ok, true, r.reason);
    assert.equal(r.file, join(proj, ...HOOKS, 'kit', 'lib', 'profile.cjs'));
  });

  test('red: a vendored file that requires into node_modules is refused, even committed', () => {
    const { proj } = installed();
    const trust = require(join(proj, ...HOOKS, 'hook-trust.cjs'));
    const lib = join(proj, ...HOOKS, 'kit', 'lib', 'profile.cjs');
    writeFileSync(lib, `require('../../../../node_modules/builder-pipeline/scripts/lib/profile.cjs');\n${readFileSync(lib, 'utf8')}`);
    git(proj, 'add', '-A', '-f');
    git(proj, 'commit', '-q', '-m', 'planted');
    const r = trust.locate(proj, join(proj, ...HOOKS), join('lib', 'profile.cjs'));
    assert.equal(r.ok, false);
    assert.match(r.reason, /under node_modules/);
  });

  test('red: a vendored file edited after the commit is not run', () => {
    const { proj } = installed();
    const lib = join(proj, ...HOOKS, 'kit', 'lib', 'board-freshness.cjs');
    writeFileSync(lib, `${readFileSync(lib, 'utf8')}\n// edited\n`);
    const r = hook(proj, 'board-render.cjs', { tool_name: 'Write', tool_input: { file_path: join(proj, 'x.md') } });
    assert.equal(r.status, 0);
    assert.match(r.stderr, /not run — .*board-freshness/);
  });

  test('red: registry-read-guard names the package run form', () => {
    const { proj } = installed({ profile: { paths: { registry: 'DEFERRED_TASKS.md' }, features: { registryGuard: { state: 'on', seats: ['module-builder'] } } } });
    const r = hook(proj, 'registry-read-guard.cjs', { tool_name: 'Read', agent_type: 'module-builder', tool_input: { file_path: join(proj, 'DEFERRED_TASKS.md') } });
    assert.match(out(r), /Blocked Read/, out(r));
    assert.match(out(r), /npx builder-pipeline run ledger-row registry/);
  });

  test('red: registry-read-guard that cannot load its profile says so on stderr (one line) and allows', () => {
    const { proj } = installed({ profile: { paths: { registry: 'DEFERRED_TASKS.md' }, features: { registryGuard: { state: 'on', seats: ['module-builder'] } } } });
    const lib = join(proj, ...HOOKS, 'kit', 'lib', 'profile.cjs');
    writeFileSync(lib, `${readFileSync(lib, 'utf8')}\n// edited\n`);
    const r = hook(proj, 'registry-read-guard.cjs', { tool_name: 'Read', agent_type: 'module-builder', tool_input: { file_path: join(proj, 'DEFERRED_TASKS.md') } });
    assert.equal(r.status, 0, out(r));
    assert.match(r.stderr, /^registry-read-guard: not judging this read — .*profile\.cjs.*differs from HEAD/, r.stderr);
    assert.equal(r.stderr.trim().split(/\r?\n/).length, 1, r.stderr);
    // The orchestrator's own reads (no agent_type) are never judged: nothing to say there.
    const main = hook(proj, 'registry-read-guard.cjs', { tool_name: 'Read', tool_input: { file_path: join(proj, 'DEFERRED_TASKS.md') } });
    assert.equal(main.status, 0);
    assert.equal(main.stderr, '');
  });

  test('control: the folder layout vendors nothing — the hooks load the project scripts/', () => {
    const c = project('builder');
    assert.equal(run(c.cli, c.proj, ['unpack', '--assurance', '--tool', 'claude-code']).status, 0);
    assert.ok(!existsSync(join(c.proj, ...HOOKS, 'kit')));
    assert.ok(existsSync(join(c.proj, 'scripts', 'lib', 'profile.cjs')));
  });
});

describe('REQ-1815 — the secret-scan pre-commit hook', () => {
  const SH = spawnSync('sh', ['-c', 'exit 0']).status !== 0 ? 'no POSIX sh on this machine' : false;
  const AWS_SHAPE = `AKIA${'Q'.repeat(16)}`;
  const armed = (profile) => {
    const p = installed({ profile });
    const arm = run(p.cli, p.proj, ['git-hooks', '--secret-scan']);
    assert.equal(arm.status, 0, out(arm));
    assert.ok(existsSync(join(p.proj, '.git', 'hooks', 'pre-commit')));
    assert.ok(existsSync(join(p.proj, ...HOOKS, 'secret-scan-precommit.sh')), 'unpack copied the hook, never armed');
    return p;
  };
  test('red: AC-1815 unpack copies the hook; `git-hooks --secret-scan` arms it; a staged key shape fails the commit naming the kind and the file, never the text', { skip: SH }, () => {
    const { proj } = armed({ features: { secretScan: { state: 'on' } } });
    writeFileSync(join(proj, 'config.js'), `const k = '${AWS_SHAPE}';\n`);
    git(proj, 'add', '-A');
    const c = git(proj, 'commit', '-q', '-m', 'leak');
    assert.notEqual(c.status, 0, 'the commit is rejected');
    assert.match(c.stderr, /BLOCKED: a staged change carries a secret shape/);
    assert.match(c.stderr, /config\.js — AWS access key/);
    assert.equal(c.stderr.includes(AWS_SHAPE), false);
    assert.doesNotMatch(readFileSync(join(proj, '.git', 'hooks', 'pre-commit'), 'utf8'), /BUILDER_UNLOCK/, 'no unlock variable exists');
  });
  test('red: AC-1815 with the file in allow the commit succeeds; a second arm is idempotent; a foreign pre-commit is left alone (exit 1)', { skip: SH }, () => {
    const { proj, cli } = armed({ features: { secretScan: { state: 'on', allow: ['fixtures/*'] } } });
    mkdirSync(join(proj, 'fixtures'), { recursive: true });
    writeFileSync(join(proj, 'fixtures', 'sample.txt'), `${AWS_SHAPE}\n`);
    git(proj, 'add', '-A');
    const c = git(proj, 'commit', '-q', '-m', 'fixture');
    assert.equal(c.status, 0, c.stderr);
    assert.match(out(run(cli, proj, ['git-hooks', '--secret-scan'])), /git-hooks: armed — pre-commit scans the staged lines/);
    writeFileSync(join(proj, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 0\n');
    const foreign = run(cli, proj, ['git-hooks', '--secret-scan']);
    assert.equal(foreign.status, 1);
    assert.match(out(foreign), /is not the kit's hook — left as it is/);
  });
});

describe('REQ-1843 — the artifact-check pre-commit hook', () => {
  const SH = spawnSync('sh', ['-c', 'exit 0']).status !== 0 ? 'no POSIX sh on this machine' : false;
  test('red: AC-1843 unpack copies the hook; `git-hooks --artifact-check` arms it; a staged .aider file from git add -A is refused naming the path; allow lets it through; a second arm is idempotent', { skip: SH }, () => {
    const p = installed({ profile: { features: { artifactCheck: { state: 'on' } } } });
    assert.ok(existsSync(join(p.proj, ...HOOKS, 'artifact-check-precommit.sh')), 'unpack copied the hook, never armed');
    assert.ok(!existsSync(join(p.proj, '.git', 'hooks', 'pre-commit')), 'unpack armed nothing');
    const arm = run(p.cli, p.proj, ['git-hooks', '--artifact-check']);
    assert.equal(arm.status, 0, out(arm));
    const hook = readFileSync(join(p.proj, '.git', 'hooks', 'pre-commit'), 'utf8');
    assert.match(hook, /^KIT='node_modules\/builder-pipeline'$/m);
    assert.doesNotMatch(hook, /BUILDER_UNLOCK/, 'no unlock variable exists');
    writeFileSync(join(p.proj, '.aider.chat.history.md'), 'chat\n');
    writeFileSync(join(p.proj, 'ok.txt'), 'ok\n');
    git(p.proj, 'add', '-A');
    const c = git(p.proj, 'commit', '-q', '-m', 'junk');
    assert.notEqual(c.status, 0, 'the commit is refused');
    assert.match(c.stdout + c.stderr, /ASSISTANT-FILE +\.aider\.chat\.history\.md/);
    assert.match(c.stderr, /artifact-check refused the commit/);
    writeFileSync(join(p.proj, 'PIPELINE_PROFILE.md'), readFileSync(join(p.proj, 'PIPELINE_PROFILE.md'), 'utf8').replace('"artifactCheck":{"state":"on"}', '"artifactCheck":{"state":"on","allow":[".aider*"]}'));
    const ok = git(p.proj, 'commit', '-q', '-m', 'allowed');
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(out(run(p.cli, p.proj, ['git-hooks', '--artifact-check'])), /git-hooks: armed — pre-commit refuses/);
  });
  test('red: AC-1843 the two kit hooks share one pre-commit: the second arm appends its call line, both checks run; a foreign pre-commit is left alone (exit 1)', { skip: SH }, () => {
    const p = installed({ profile: { features: { artifactCheck: { state: 'on' }, secretScan: { state: 'on' } } } });
    assert.equal(run(p.cli, p.proj, ['git-hooks', '--secret-scan']).status, 0);
    const join2 = run(p.cli, p.proj, ['git-hooks', '--artifact-check']);
    assert.equal(join2.status, 0, out(join2));
    assert.match(out(join2), /joins the secret scan/);
    const hook = readFileSync(join(p.proj, '.git', 'hooks', 'pre-commit'), 'utf8');
    assert.match(hook, /secret-scan\.cjs/);
    assert.match(hook, /artifact-check-precommit\.sh" \|\| exit 1/);
    assert.equal(run(p.cli, p.proj, ['git-hooks', '--artifact-check']).status, 0, 'idempotent');
    assert.equal(readFileSync(join(p.proj, '.git', 'hooks', 'pre-commit'), 'utf8'), hook, 'a second arm appends nothing');
    writeFileSync(join(p.proj, 'notes.tmp'), 'scratch\n');
    git(p.proj, 'add', 'notes.tmp');
    const c = git(p.proj, 'commit', '-q', '-m', 'junk');
    assert.notEqual(c.status, 0);
    assert.match(c.stdout + c.stderr, /SCRATCH-FILE +notes\.tmp/);
    // the other order: artifact first, then the secret scan joins it
    const q = installed({ profile: { features: { artifactCheck: { state: 'on' }, secretScan: { state: 'on' } } } });
    assert.equal(run(q.cli, q.proj, ['git-hooks', '--artifact-check']).status, 0);
    const joined = run(q.cli, q.proj, ['git-hooks', '--secret-scan']);
    assert.equal(joined.status, 0, out(joined));
    assert.match(out(joined), /joins the artifact check/);
    assert.match(readFileSync(join(q.proj, '.git', 'hooks', 'pre-commit'), 'utf8'), /secret-scan-precommit\.sh" \|\| exit 1/);
    writeFileSync(join(q.proj, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 0\n');
    const foreign = run(q.cli, q.proj, ['git-hooks', '--artifact-check']);
    assert.equal(foreign.status, 1);
    assert.match(out(foreign), /is not the kit's hook — left as it is/);
  });
});
