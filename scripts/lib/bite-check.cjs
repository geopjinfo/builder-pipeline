'use strict';
/**
 * bite-check — does every added or changed test fail at the base commit? (specs/pipeline-cost-4.spec.md REQ-2035, D157)
 *
 * WHY. The red-first rule is in every persona, and the third benchmark bed still counted 2.82 weak assertions per kit
 * run against 1.44 for the bare agent, almost all of them from the builder seat. The benchmark's measure is simple: an
 * added test that passes before the change asserts nothing about the change. This check applies the same measure
 * before the builder's return is accepted.
 *
 * HOW. The test files added or changed since `since` (committed, staged, unstaged, untracked) are copied, in their
 * current form, into a temporary worktree checked out at `since`, and the command runs on each file there. A file
 * whose run exits 0 at the base is WEAK. The working tree is never touched; the worktree is removed on every path,
 * including a thrown error. `node_modules` of the repository is linked into the worktree so the base can run.
 *
 * PER TEST CASE (specs/pipeline-smart-3.spec.md REQ-2064, D199). The benchmark grader counts weak assertions per test
 * case, and fifth-01 counted 3.10 per kit run while this check, per file, printed WEAK in 4 of 50 cells: a file with one
 * biting case and four passing ones exits non-zero and read as clean. When the base run prints TAP (`node --test` does
 * with `--test-reporter=tap`, which `tapCommand` adds to a node test command), every `ok` case of the file is read. A
 * case that passes at the base and that the base's own version of the file does not already hold is weak:
 * `WEAK: <file> › <case> passes at <base>`. Output that is not TAP keeps the per-file reading.
 *
 * A free check: no §16 feature, no off state. The command comes from `--command` or from §16 `commands.affected`;
 * `{files}` in it is replaced by the file list, or the list is appended.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TEST_PATH = /(?:^|\/)(?:tests?|__tests__|spec)\/[^/]*$|(?:^|\/)(?:tests?|__tests__|spec)\/.*\.[cm]?[jt]sx?$|\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)test_[^/]*\.py$|_test\.(?:go|py|rb|ex|exs)$|_spec\.rb$/;
/** Fixtures, snapshots and helpers live beside tests and are not tests. */
const NOT_TEST = /(?:^|\/)(?:fixtures|__snapshots__|__mocks__|helpers?|support|utils?)\//;
const EXIT = { bite: 0, weak: 1, error: 2 };

const norm = (p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '');
const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });

/** The repository root of `cwd`, or null. */
function repoRoot(cwd) {
  const r = git(cwd, ['rev-parse', '--show-toplevel']);
  return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : null;
}

/** True when `p` is a test file by folder or by name. */
function isTestFile(p) {
  const n = norm(p);
  return TEST_PATH.test(n) && !NOT_TEST.test(n);
}

/**
 * The test files added or changed since `since` that still exist in the working tree.
 * @returns {{ ok: true, files: string[] } | { ok: false, error: string }}
 */
function changedTests(root, since) {
  const ok = git(root, ['rev-parse', '--verify', '--quiet', `${since}^{commit}`]);
  if (ok.status !== 0) return { ok: false, error: `"${since}" is not a commit in this repository` };
  const diff = git(root, ['diff', '--name-status', '-z', '-M', since, '--']);
  if (diff.status !== 0) return { ok: false, error: (diff.stderr || 'git diff failed').trim() };
  const paths = new Set();
  const fields = diff.stdout.split('\0').filter((f) => f.length > 0);
  for (let i = 0; i < fields.length; i++) {
    const status = fields[i];
    if (/^[RC]/.test(status)) {
      paths.add(norm(fields[i + 2]));
      i += 2;
    } else {
      if (!/^D/.test(status)) paths.add(norm(fields[i + 1]));
      i += 1;
    }
  }
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard', '-z']);
  for (const p of (untracked.stdout || '').split('\0').filter(Boolean)) paths.add(norm(p));
  return { ok: true, files: [...paths].filter((p) => isTestFile(p) && fs.existsSync(path.join(root, p))).sort() };
}

/** The command for one file list: `{files}` replaced, or the list appended. */
function commandFor(template, files) {
  const list = files.map((f) => (/[\s"']/.test(f) ? JSON.stringify(f) : f)).join(' ');
  return template.includes('{files}') ? template.split('{files}').join(list) : `${template} ${list}`;
}

/** A node test command (`--test` as its own argument) with the TAP reporter, so that the cases can be read. */
function tapCommand(template) {
  const t = String(template);
  if (/--test-reporter\b/.test(t) || !/(^|\s)--test(?=\s|$)/.test(t)) return t;
  return t.replace(/(^|\s)--test(?=\s|$)/, '$1--test --test-reporter=tap');
}

/**
 * A project's test command, `{files}` in place of its file patterns, from a script that runs `node --test` (the §16
 * `commands.tier` or the package.json `test` script). Null when the script is not a node test run.
 */
function commandFromScript(script) {
  const s = String(script || '').trim();
  if (!/(^|\s)--test(?=\s|$)/.test(s) || /\{files\}/.test(s)) return /\{files\}/.test(s) ? s : null;
  const words = s.match(/"[^"]*"|'[^']*'|\S+/g) || [];
  const at = words.findIndex((w) => w === '--test');
  // A file pattern is quoted or carries a slash, a star or an extension; flags and their values stay.
  const pattern = (w) => /^["']/.test(w) || /[/*.]/.test(w);
  const kept = words.slice(0, at + 1).concat(words.slice(at + 1).filter((w) => !pattern(w)));
  return `${kept.join(' ')} {files}`;
}

/**
 * The TAP test cases of one run's output: `[{ name, ok, parent }]` in order, a parent being a case whose subtests
 * printed before it (they are counted; the parent is not). Null when the output holds no TAP case line.
 */
function parseTap(stdout) {
  const cases = [];
  let lastIndent = -1;
  let any = false;
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const m = /^(\s*)(not )?ok\b\s*\d*\s*-?\s*(.*?)\s*(?:#\s*(SKIP|TODO)\b.*)?$/i.exec(line);
    if (!m) continue;
    any = true;
    if (m[4]) { lastIndent = m[1].length; continue; }
    const indent = m[1].length;
    const parent = lastIndent > indent;
    lastIndent = indent;
    cases.push({ name: m[3], ok: !m[2], parent });
  }
  return any ? cases : null;
}

/** True when the file at `since` already holds the case name (a modified file keeps its old cases). */
function heldAtBase(root, since, file, name) {
  if (!name) return false;
  const r = git(root, ['show', `${since}:${file}`]);
  return r.status === 0 && r.stdout.includes(name);
}

/**
 * Run the check. `spawn` is injectable for tests of the library itself.
 * @param {{ root: string, since: string, command: string, timeoutMs?: number, spawn?: Function }} o
 * @returns {{ ok: true, since: string, files: string[], weak: string[], bite: string[] } | { ok: false, error: string }}
 */
function check(o) {
  const started = Date.now();
  const r = run(o);
  // REQ-2083: the milliseconds the check took, so a run can say what its safety checks cost in time
  return r && r.ok ? { ...r, elapsedMs: Date.now() - started } : r;
}

function run({ root, since, command, timeoutMs = 10 * 60 * 1000, spawn = spawnSync }) {
  const changed = changedTests(root, since);
  if (!changed.ok) return changed;
  if (!changed.files.length) return { ok: true, since, files: [], weak: [], bite: [] };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bite-check-'));
  const worktree = path.join(dir, 'base');
  try {
    const add = git(root, ['worktree', 'add', '--detach', '-q', worktree, since]);
    if (add.status !== 0) return { ok: false, error: (add.stderr || 'git worktree add failed').trim() };
    const modules = path.join(root, 'node_modules');
    if (fs.existsSync(modules) && !fs.existsSync(path.join(worktree, 'node_modules'))) {
      try { fs.symlinkSync(modules, path.join(worktree, 'node_modules'), 'junction'); } catch { /* the base runs without it */ }
    }
    // A runner started inside another test process inherits its context and can report instead of exit; the base
    // run must answer with its own exit code.
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const weak = [];
    const bite = [];
    const weakCases = [];
    const cases = {};
    const baseHolds = {};
    for (const f of changed.files) {
      const dst = path.join(worktree, ...f.split('/'));
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(root, ...f.split('/')), dst);
    }
    const cmd = tapCommand(command);
    for (const f of changed.files) {
      const r = spawn(commandFor(cmd, [f]), { cwd: worktree, shell: true, encoding: 'utf8', windowsHide: true, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env });
      (r.status === 0 ? weak : bite).push(f);
      const tap = r.status === 0 ? null : parseTap(r.stdout);
      if (!tap) continue;
      const leaves = tap.filter((c) => !c.parent);
      cases[f] = { total: leaves.length, weak: 0 };
      for (const c of leaves) {
        if (!c.ok) continue;
        if (!(f in baseHolds)) baseHolds[f] = git(root, ['cat-file', '-e', `${since}:${f}`]).status === 0;
        if (baseHolds[f] && heldAtBase(root, since, f, c.name)) continue;
        cases[f].weak++;
        weakCases.push({ file: f, name: c.name });
      }
    }
    return { ok: true, since, files: changed.files, weak, bite, weakCases, cases };
  } finally {
    git(root, ['worktree', 'remove', '--force', worktree]);
    fs.rmSync(dir, { recursive: true, force: true });
    git(root, ['worktree', 'prune']);
  }
}

/** The lines printed for a result. */
function render(result) {
  // --since HEAD after a commit measures nothing: say so, so that the orchestrator passes the run's Base: commit
  if (!result.files.length) return [`bite-check: no test files changed since ${result.since}${/^HEAD$/i.test(String(result.since)) ? ' (the base is HEAD: a committed change is not measured; pass the Base: commit the run recorded)' : ''}`];
  const lines = result.weak.map((f) => `WEAK: ${f} passes at ${result.since}`);
  for (const c of result.weakCases || []) lines.push(`WEAK: ${c.file} › ${c.name} passes at ${result.since}`);
  const count = weakCount(result);
  lines.push(`BITE: ${result.bite.length} test file(s) fail at ${result.since}${count ? `; WEAK: ${count}` : ''}`);
  return lines;
}

/** Weak files plus weak cases inside files that bite. */
const weakCount = (result) => result.weak.length + (result.weakCases || []).length;
const exitCode = (result) => (weakCount(result) ? EXIT.weak : EXIT.bite);

module.exports = { EXIT, TEST_PATH, repoRoot, isTestFile, changedTests, commandFor, tapCommand, commandFromScript, parseTap, check, render, weakCount, exitCode };
