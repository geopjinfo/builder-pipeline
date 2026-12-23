'use strict';
/**
 * test-edit-check — did the diff change an existing test file the brief does not name? (specs/pipeline-smart-2.spec.md
 * REQ-2057, D186)
 *
 * WHY. On the fourth benchmark bed every miss of three tasks was the same shape: every hidden test passed, and the
 * diff had removed or changed a line in an existing test file the task did not name (two lines of
 * `test/core/core.test.ts` in eleven cells; one line of `test/api/openapi.test.ts`). The grading rule counts such an
 * edit as not solved, and a reviewer reads it the same way: a test that asserted the old behaviour was bent to the new
 * one without the brief asking for it. The builder's `files changed:` line names the production files; nothing named
 * the tests. This check names them.
 *
 * HOW. The test files changed since `since` (committed, staged, unstaged) are split: added files are new tests and
 * pass; a deleted test file is `DELETED-TEST:`; a modified file the brief names (its path appears in the brief) is
 * `NAMED-TEST:`; a modified file the brief does not name is `EXTENDED:` when the diff only adds lines, and
 * `UNNAMED-TEST:` when it removes or changes one. Exit 1 on any `UNNAMED-TEST:` or `DELETED-TEST:` line, 0 otherwise,
 * 2 on a bad argument. A free check: no §16 feature, no off state. Pure over the git readings; the CLI reads the brief.
 */
const { spawnSync } = require('node:child_process');
const bite = require('./bite-check.cjs');
const sizer = require('./size-task.cjs');

const EXIT = { ok: 0, unnamed: 1, error: 2 };
const norm = (p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '');
const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });

/**
 * Every test file changed since `since` with its status and line counts.
 * @returns {{ ok: true, files: { path: string, status: 'A'|'M'|'D', added: number, removed: number }[] } | { ok: false, error: string }}
 */
function changedTests(root, since) {
  const ok = git(root, ['rev-parse', '--verify', '--quiet', `${since}^{commit}`]);
  if (ok.status !== 0) return { ok: false, error: `"${since}" is not a commit in this repository` };
  const diff = git(root, ['diff', '--name-status', '-z', '-M', since, '--']);
  if (diff.status !== 0) return { ok: false, error: (diff.stderr || 'git diff failed').trim() };
  const status = new Map();
  const fields = diff.stdout.split('\0').filter((f) => f.length > 0);
  for (let i = 0; i < fields.length; i++) {
    const s = fields[i];
    if (/^[RC]/.test(s)) {
      // a rename is a delete of the old test and an add of the new one; the old name's assertions are gone
      status.set(norm(fields[i + 1]), 'D');
      status.set(norm(fields[i + 2]), 'A');
      i += 2;
    } else {
      status.set(norm(fields[i + 1]), s[0] === 'D' ? 'D' : s[0] === 'A' ? 'A' : 'M');
      i += 1;
    }
  }
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard', '-z']);
  for (const p of (untracked.stdout || '').split('\0').filter(Boolean)) status.set(norm(p), 'A');
  const files = [];
  for (const [p, s] of status) {
    if (!bite.isTestFile(p)) continue;
    let added = 0;
    let removed = 0;
    if (s === 'M') {
      const n = git(root, ['diff', '--numstat', since, '--', p]);
      const m = /^(\d+|-)\t(\d+|-)\t/.exec(n.stdout || '');
      if (m) { added = Number(m[1]) || 0; removed = Number(m[2]) || 0; }
    }
    files.push({ path: p, status: s, added, removed });
  }
  return { ok: true, files: files.sort((a, b) => a.path.localeCompare(b.path)) };
}

/**
 * The reading of a change list against a brief.
 * @param {{ path, status, added, removed }[]} files  from changedTests
 * @param {string} brief  the brief text; the paths it names are the test files it allows an edit to
 * @returns {{ ok: true, since, named: string[], unnamed: {path, removed}[], deleted: string[], extended: {path, added}[], added: string[], namedIn: string[] }}
 */
function read(files, brief, since) {
  const namedIn = sizer.namedPaths(String(brief || ''));
  const out = { ok: true, since, named: [], unnamed: [], deleted: [], extended: [], added: [], namedIn };
  for (const f of files) {
    if (f.status === 'A') { out.added.push(f.path); continue; }
    if (f.status === 'D') { out.deleted.push(f.path); continue; }
    if (namedIn.includes(f.path)) out.named.push(f.path);
    else if (f.removed === 0) out.extended.push({ path: f.path, added: f.added });
    else out.unnamed.push({ path: f.path, removed: f.removed });
  }
  return out;
}

/** Run the check on a repository. */
function check({ root, since, brief }) {
  const changed = changedTests(root, since);
  if (!changed.ok) return changed;
  return read(changed.files, brief, since);
}

/** The lines printed for a result. */
function render(r) {
  const total = r.named.length + r.unnamed.length + r.deleted.length + r.extended.length;
  if (!total) return [`test-edit-check: no existing test file changed since ${r.since}${r.added.length ? ` (${r.added.length} added)` : ''}`];
  const lines = [];
  for (const p of r.deleted) lines.push(`DELETED-TEST: ${p} — restore it; a deleted test asserts nothing`);
  for (const u of r.unnamed) lines.push(`UNNAMED-TEST: ${u.path} (${u.removed} line(s) removed or changed; the brief does not name it)`);
  for (const e of r.extended) lines.push(`EXTENDED: ${e.path} (+${e.added} lines, nothing removed)`);
  for (const p of r.named) lines.push(`NAMED-TEST: ${p} (edited; the brief names it)`);
  lines.push(`TEST-EDITS: ${total} existing test file(s) changed since ${r.since}, ${r.unnamed.length + r.deleted.length} unnamed${r.added.length ? `; ${r.added.length} added` : ''}`);
  return lines;
}

const exitCode = (r) => (r.unnamed.length || r.deleted.length ? EXIT.unnamed : EXIT.ok);

module.exports = { EXIT, changedTests, read, check, render, exitCode };
