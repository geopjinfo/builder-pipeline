/**
 * REQ-2033 to REQ-2039 — the third-01 keep, fix and cut list (specs/pipeline-cost-4.spec.md). The foreground guard
 * on a background seat dispatch, the `bite-check` free check, the builder's patch and test rules, the extras as an
 * opt-in install, Sonnet as the strong tier default and the Codex target (a legacy target then; a native target again
 * since codex-target AM-34, REQ-2074). Measurement: EXPERIMENTS §28.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const profile = require('../scripts/lib/profile.cjs');
const guard = require('../hooks/claude-code/foreground-guard.cjs');
const toolGroups = require('../scripts/lib/tool-groups.cjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const tmp = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix));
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
  const r = sh(cwd, 'git', args);
  assert.equal(r.status, 0, r.out);
  return r.stdout.trim();
};
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
/** A project with the kit copied in as builder/ (the folder layout). */
function project() {
  const proj = tmp('kit-cost4-');
  copyKit(join(proj, 'builder'));
  return proj;
}
const cli = (proj, args) => sh(proj, process.execPath, ['builder/cli.js', ...args]);
const ok = (r) => { assert.equal(r.status, 0, r.out); return r.out; };
const has = (proj, rel) => existsSync(join(proj, ...rel.split('/')));
const lock = (proj) => JSON.parse(readFileSync(join(proj, 'builder.lock.json'), 'utf8'));

const withFeatures = (features, paths = {}) => profile.merge(profile.DEFAULTS, { features, paths });
const on = withFeatures({ foregroundGuard: { state: 'experimental-on' } });

describe('REQ-2033 — the foreground guard denies a background seat dispatch', () => {
  test('red: AC-2033a a run open now, Task with run_in_background → blocked, the reason names REQ-2004 and the foreground', () => {
    const root = tmp('fg4-');
    write(root, '.pipeline/k1/run.jsonl', '{"event":"run.start"}\n');
    const d = guard.decide({ tool_name: 'Task', tool_input: { run_in_background: true, subagent_type: 'module-builder' } }, on, { root });
    assert.equal(d.block, true);
    assert.match(d.reason, /REQ-2004/);
    assert.match(d.reason, /foreground/);
    assert.match(d.reason, /run_in_background/);
  });
  test('red: AC-2033b Agent with run_in_background is the same tool under its newer name', () => {
    const root = tmp('fg4-');
    write(root, '.pipeline/k1/state.md', 'Now: phase 2\n');
    assert.equal(guard.decide({ tool_name: 'Agent', tool_input: { run_in_background: true, subagent_type: 'module-builder' } }, on, { root }).block, true);
    assert.deepEqual(guard.DISPATCH_TOOLS, ['Task', 'Agent']);
  });
  test('red: AC-2033c a foreground dispatch passes, with the flag absent or false', () => {
    const root = tmp('fg4-');
    write(root, '.pipeline/k1/state.md', 'Now: phase 2\n');
    // since pipeline-smart-4 (AM-26) a dispatch without the flag passes with the flag pinned to false in updatedInput
    assert.deepEqual(guard.decide({ tool_name: 'Task', tool_input: { subagent_type: 'module-builder' } }, on, { root }), { block: false, update: { subagent_type: 'module-builder', run_in_background: false } });
    assert.deepEqual(guard.decide({ tool_name: 'Task', tool_input: { run_in_background: false } }, on, { root }), { block: false });
  });
  test('red: AC-2033d the key off, or scope run with no open run → passes', () => {
    const root = tmp('fg4-');
    const input = { tool_name: 'Task', tool_input: { run_in_background: true } };
    assert.deepEqual(guard.decide(input, withFeatures({ foregroundGuard: { state: 'experimental-off' } }), { root }), { block: false });
    assert.deepEqual(guard.decide(input, on, { root }), { block: false });
  });
  test('red: AC-2033e scope project blocks a background dispatch with no run folder at all', () => {
    const root = tmp('fg4-');
    const project = withFeatures({ foregroundGuard: { state: 'on', scope: 'project' } });
    const d = guard.decide({ tool_name: 'Agent', tool_input: { run_in_background: true } }, project, { root });
    assert.equal(d.block, true);
    assert.match(d.reason, /run_in_background/);
  });
  test('red: AC-2033f the settings entry, hooks/README.md and FEATURES.md name Task and Agent and the background rule', () => {
    assert.match(read('adapters/claude-code.md'), /"matcher": "ScheduleWakeup\|CronCreate\|Monitor\|Task\|Agent"/);
    assert.match(read('hooks/README.md'), /run_in_background/);
    assert.match(read('FEATURES.md'), /run_in_background/);
    assert.match(read('hooks/claude-code/foreground-guard.cjs'), /REQ-2033/);
  });
});

describe('REQ-2034 — a run never ends its turn with a seat running', () => {
  test('red: AC-2034 the pipeline skill and the sizing reference carry the three sentences', () => {
    for (const file of ['skills/build-module-pipeline.md', 'skills/references/sizing.md']) {
      const text = read(file);
      assert.match(text, /never dispatched in the background/, file);
      assert.match(text, /task id/, file);
      assert.match(text, /never ends its turn/, file);
      assert.match(text, /REQ-2034/, file);
    }
    assert.match(read('skills/build-module-pipeline.md'), /full return in hand/);
  });
});

/** A git repository with one source file and one committed test; returns its root. */
function repo() {
  const root = tmp('bite-');
  git(root, 'init', '-q');
  git(root, 'config', 'user.email', 'kit@example.invalid');
  git(root, 'config', 'user.name', 'kit');
  git(root, 'config', 'commit.gpgsign', 'false');
  write(root, 'src.mjs', 'export const one = () => 1;\n');
  write(root, 't/base.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('one', () => assert.equal(one(), 1));\n");
  git(root, 'add', 'src.mjs', 't/base.test.mjs');
  git(root, 'commit', '-q', '-m', 'base');
  return root;
}
const bite = (root, args) => sh(root, process.execPath, [join(PACK, 'scripts', 'bite-check.mjs'), ...args]);
const CMD = `${process.execPath} --test {files}`;
const worktrees = (root) => (existsSync(join(root, '.git', 'worktrees')) ? readdirSync(join(root, '.git', 'worktrees')) : []);

describe('REQ-2035 — bite-check, the free check that an added test fails at the base', () => {
  test('red: AC-2035a a test that needs the new code fails at HEAD → BITE, exit 0; no worktree is left', () => {
    const root = repo();
    write(root, 'src.mjs', 'export const one = () => 1;\nexport const add = (a, b) => a + b;\n');
    write(root, 't/a.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { add } from '../src.mjs'; test('add', () => assert.equal(add(1, 2), 3));\n");
    const r = bite(root, ['--since', 'HEAD', '--command', CMD]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /^BITE: 1 test file\(s\) fail at HEAD$/m);
    assert.deepEqual(worktrees(root), []);
    assert.match(readFileSync(join(root, 'src.mjs'), 'utf8'), /add/, 'the working tree is untouched');
  });
  test('red: AC-2035b a test that passes at HEAD too → WEAK, exit 1; --json lists weak and bite', () => {
    const root = repo();
    write(root, 't/a.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('bites', () => assert.equal(one(), 2));\n");
    write(root, 't/b.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; test('weak', () => assert.equal(1 + 1, 2));\n");
    const r = bite(root, ['--since', 'HEAD', '--command', CMD]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /^WEAK: t\/b\.test\.mjs passes at HEAD$/m);
    assert.doesNotMatch(r.out, /WEAK: t\/a\.test\.mjs/);
    const j = JSON.parse(bite(root, ['--since', 'HEAD', '--command', CMD, '--json']).stdout);
    assert.deepEqual(j.weak, ['t/b.test.mjs']);
    assert.deepEqual(j.bite, ['t/a.test.mjs']);
    assert.equal(j.since, 'HEAD');
    assert.deepEqual(worktrees(root), []);
  });
  test('red: AC-2035b2 a committed test changed since the base counts too', () => {
    const root = repo();
    write(root, 't/base.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; test('still weak', () => assert.ok(true));\n");
    const r = bite(root, ['--since', 'HEAD', '--command', CMD]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /^WEAK: t\/base\.test\.mjs passes at HEAD$/m);
  });
  test('red: AC-2035c only a source file changed → one line, exit 0', () => {
    const root = repo();
    write(root, 'src.mjs', 'export const one = () => 1;\nexport const two = () => 2;\n');
    const r = bite(root, ['--since', 'HEAD', '--command', CMD]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /^bite-check: no test files changed since HEAD \(the base is HEAD/m);
  });
  test('red: AC-2035d no --command and no commands.affected → not configured, exit 2', () => {
    const root = repo();
    write(root, 't/a.test.mjs', "import test from 'node:test'; test('x', () => {});\n");
    const r = bite(root, ['--since', 'HEAD']);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /^bite-check: not configured — pass --command/m);
  });
  test('red: AC-2035d2 commands.affected in §16 is the default command', () => {
    const root = repo();
    const template = read('PIPELINE_PROFILE.template.md');
    const filled = template.replace('"affected": null', `"affected": ${JSON.stringify(CMD)}`);
    assert.notEqual(filled, template);
    writeFileSync(join(root, 'PIPELINE_PROFILE.md'), filled);
    write(root, 't/b.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; test('weak', () => assert.equal(1, 1));\n");
    const r = bite(root, ['--since', 'HEAD']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /^WEAK: t\/b\.test\.mjs passes at HEAD$/m);
  });
  test('red: AC-2035e an unknown base, an unknown argument, no repository → exit 2 each', () => {
    const root = repo();
    assert.equal(bite(root, ['--since', 'nope', '--command', CMD]).status, 2);
    assert.equal(bite(root, ['--since', 'HEAD', '--command', CMD, '--bogus']).status, 2);
    assert.equal(bite(root, ['--command', CMD]).status, 2, '--since is required');
    assert.equal(bite(tmp('nogit-'), ['--since', 'HEAD', '--command', CMD]).status, 2);
    assert.deepEqual(worktrees(root), []);
  });
  test('red: AC-2035f bite-check is a pipeline-group script with a usage line from run-hint', () => {
    assert.equal(toolGroups.groupOf('scripts/bite-check.mjs'), 'pipeline');
    assert.ok(existsSync(join(PACK, 'scripts', 'lib', 'bite-check.cjs')));
  });
});

describe('REQ-2036 — the builder\'s patch and test rules, carried by the hand-back check on every track', () => {
  test('red: AC-2036a the builder persona names bite-check, the planned files, the unplanned-file reason and the files-changed line', () => {
    const text = read('agents/module-builder.md');
    assert.match(text, /bite-check/);
    assert.match(text, /files changed: /);
    assert.match(text, /unplanned/);
    assert.match(text, /REQ-2036/);
  });
  test('red: AC-2036b the hand-back check runs bite-check on every track; WEAK is a FIX row; an unplanned file needs a reason', () => {
    const skill = read('skills/build-module-pipeline.md');
    assert.match(skill, /bite-check(?:\.mjs)? --since/);
    assert.match(skill, /every track/);
    assert.match(skill, /`WEAK:`[^\n]*`FIX-n`/);
    assert.match(skill, /unplanned/);
  });
  test('red: AC-2036c the SMALL run steps run bite-check after the builder', () => {
    const ref = read('skills/references/sizing.md');
    const small = ref.slice(ref.indexOf('## The SMALL run'), ref.indexOf('## The MEDIUM step'));
    assert.match(small, /bite-check(?:\.mjs)? --since/);
  });
});

describe('REQ-2037 — the extras install only with --extras', () => {
  test('red: AC-2037a a plain unpack installs no extra skill and no extra persona; the lock says noExtras', () => {
    const proj = project();
    const out = ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code']));
    assert.ok(!has(proj, '.claude/skills/caveman'), 'caveman installed by default');
    assert.ok(!has(proj, '.claude/agents/repo-auditor.md'), 'repo-auditor installed by default');
    assert.ok(has(proj, '.claude/agents/module-builder.md'));
    assert.equal(lock(proj).install.noExtras, true);
    assert.match(out, /extras: not installed \(--extras adds them\)/);
  });
  test('red: AC-2037b --extras installs them and the lock records it', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--extras']));
    assert.ok(has(proj, '.claude/skills/caveman/SKILL.md'));
    assert.ok(has(proj, '.claude/agents/repo-auditor.md'));
    assert.equal(lock(proj).install.noExtras, false);
  });
  test('red: AC-2037c an older lock with noExtras false keeps its extras on upgrade', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--extras']));
    rmSync(join(proj, '.claude', 'skills', 'caveman'), { recursive: true });
    const l = lock(proj);
    assert.equal(l.install.noExtras, false);
    ok(cli(proj, ['upgrade']));
    assert.ok(has(proj, '.claude/skills/caveman/SKILL.md'), 'the upgrade repeated the recorded install');
  });
  test('red: AC-2037d the default Claude Code install stays under the budget the harness measures', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code']));
    // The benchmark's `instructionBytes`: every installed file under .claude/ plus every .md/.json/.txt/.yml file.
    let bytes = 0;
    const walk = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (['.git', 'builder', 'node_modules'].includes(e.name)) continue;
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(md|json|txt|yml|yaml)$/.test(e.name) || /[\\/]\.claude[\\/]/.test(p)) bytes += statSync(p).size;
      }
    };
    walk(proj);
    // 630,000 since plan-approval-scan (AM-36, one move for every 2.3.0 lane): main measured 599,225, the plan-approval readings
    // add 8,353 bytes of hook code under .claude/hooks/ that the session never loads, and the other 2.3.0 lanes add their
    // scripts and docs; the prefix (prefix-check) is what drives cost and is unchanged. Before that 600,000 since
    // pipeline-smart-4 (AM-29): measured 586,746 plus 2 percent headroom (575,000 since pipeline-smart-2 AM-21: 563,812).
    // Before that: 575,000 since pipeline-smart-2 (AM-21): measured 563,812 plus 2 percent headroom. The FIX playbook, the report
    // gate, the FIX section of sizing.md and the hand-back rules load on demand or never; the prefix, the measure §29
    // found drives cost, is 40,962 (prefix-check).
    // 625,000 since the 2.3.0 release: the merged install measured 611,097 plus 2 percent headroom (630,000 while the
    // 2.3.0 lanes landed, plan-approval-scan AM-36; 600,000 since pipeline-smart-4 AM-29).
    assert.ok(bytes <= 625000, `${bytes} bytes installed; third-01 measured 658,161 and the spec caps the default at 625,000 (630,000 during the 2.3.0 lanes, AM-36; 600,000 before)`);
  });
  test('red: AC-2037e the docs and the setup skill say the extras need --extras', () => {
    assert.match(read('README.md'), /--extras/);
    assert.match(read('FEATURES.md'), /## Bundled utility skills \(installed with `--extras`\)/);
    assert.match(read('UNPACK.md'), /--extras/);
    assert.match(read('skills-extra/README.md'), /--extras/);
    assert.match(read('skills/setup-builder.md'), /--extras/);
    assert.doesNotMatch(read('FEATURES.md'), /installed unless `--no-extras`/);
  });
});

describe('REQ-2038 — Sonnet is the strong tier default for Claude Code', () => {
  const cc = require('../adapters/lib/claude-code.cjs');
  test('red: AC-2038a a template profile leaves the defaults in place: strong agents on sonnet, and the output names them', () => {
    const proj = project();
    const out = ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code']));
    assert.match(readFileSync(join(proj, '.claude', 'agents', 'module-planner.md'), 'utf8'), /^model: sonnet$/m);
    assert.match(readFileSync(join(proj, '.claude', 'agents', 'vuln-auditor.md'), 'utf8'), /^model: sonnet$/m);
    assert.match(out, /models: tier defaults strong=sonnet, mid=sonnet/);
  });
  test('red: AC-2038b both tier tables say sonnet for strong', () => {
    assert.deepEqual(cc.DEFAULT_MODELS, { strong: 'sonnet', mid: 'sonnet', low: 'haiku' });
    assert.match(read('cli.js'), /const TIER_TO_CLAUDE_MODEL = \{ strong: 'sonnet', mid: 'sonnet', low: 'haiku' \}/);
  });
  test('red: AC-2038c a profile that declares opus keeps it (REQ-2021 stands)', () => {
    const proj = project();
    const template = read('PIPELINE_PROFILE.template.md');
    writeFileSync(join(proj, 'PIPELINE_PROFILE.md'), template.replace(/"models":\s*\{[^}]*\}/, '"models": { "orchestrator": null, "strong": "claude-opus-5-5", "mid": null }'));
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code']));
    assert.match(readFileSync(join(proj, '.claude', 'agents', 'module-planner.md'), 'utf8'), /^model: claude-opus-5-5$/m);
  });
  test('red: AC-2038d the adapter note and the profile template name sonnet as the strong default', () => {
    assert.match(read('adapters/claude-code.md'), /`tier: strong` → `sonnet`/);
    assert.match(read('PIPELINE_PROFILE.template.md'), /\| `<e\.g\. claude-code>` \| `<e\.g\. sonnet>` \| `<e\.g\. sonnet>` \|/);
    assert.doesNotMatch(read('cli.js'), /Claude Code defaults to opus\/sonnet\/haiku/);
  });
});

describe('REQ-2039 (amended by codex-target AM-34) — the Codex target installs as a native target', () => {
  test('AC-2039a unpack --tool codex installs and prints no legacy line (AM-34)', () => {
    const proj = project();
    const out = ok(cli(proj, ['unpack', '--assurance', '--tool', 'codex']));
    assert.doesNotMatch(out, /legacy target|next major release/);
    assert.ok(has(proj, '.codex/agents/module-planner.toml'));
  });
  test('AC-2039a2 the Claude Code install prints no such line', () => {
    const proj = project();
    assert.doesNotMatch(ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code'])), /legacy target/);
  });
  test('AC-2039b doctor --tool codex prints the rows and no status line (AM-34)', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'codex']));
    const out = ok(cli(proj, ['doctor', '--tool', 'codex']));
    assert.doesNotMatch(out, /legacy target/);
    assert.ok(out.includes('personas'), out);
  });
  test('AC-2039c README, FEATURES.md and adapters/codex.md name three native targets (AM-34)', () => {
    assert.match(read('README.md'), /The native targets are `claude-code`, `codex` and `antigravity`/);
    for (const rel of ['README.md', 'FEATURES.md', 'adapters/codex.md']) assert.doesNotMatch(read(rel), /legacy target/, rel);
  });
});
