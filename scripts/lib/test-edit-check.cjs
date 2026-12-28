'use strict';
/**
 * test-edit-check — did the diff change an existing test file the brief does not name? (specs/pipeline-smart-2.spec.md
 * REQ-2057, D186, D190)
 *
 * WHY. On the fourth benchmark bed every miss of three tasks was the same shape: every hidden test passed, and the
 * diff had removed or changed a line in an existing test file the task did not name (two lines of
 * `test/core/core.test.ts` in eleven cells; one line of `test/api/openapi.test.ts`). The grading rule counts such an
 * edit as not solved, and a reviewer reads it the same way: a test that asserted the old behaviour was bent to the new
 * one without the brief asking for it. The builder's `files changed:` line names the production files; nothing named
 * the tests. This check names them, with the grader's own distinctions, so that the kit and the grader agree:
 *
 * - every tracked file under a test folder counts for a deletion, a fixture or a helper included;
 * - a modified file with no test case at the base is a shared helper: `HELPER-EDITED:`, recorded, not refused;
 * - a modified file whose removed lines all belong to an import statement, with no test case lost, is `EXTENDED:`;
 * - a rename keeps the assertions but moves them: `RENAMED-TEST:`, refused (move it back; never keep both copies);
 * - a named file that lost a test case is refused too: the brief allows an edit, not a removal.
 *
 * HOW. The test files changed since `since` (committed, staged, unstaged) are read from git: added files are new tests
 * and pass; a deleted one is `DELETED-TEST:`; a renamed one `RENAMED-TEST:`; a modified one the brief names (its path
 * appears in the brief) is `NAMED-TEST:` (exit 1 when a test case was removed); a modified one the brief does not name
 * is `HELPER-EDITED:` (no test case at the base), `EXTENDED:` (nothing removed, or only import lines rewrapped, no test
 * case lost) or `UNNAMED-TEST:`. Exit 1 on any `UNNAMED-TEST:`, `DELETED-TEST:`, `RENAMED-TEST:` or a named file that
 * lost a case, 0 otherwise, 2 on a bad argument. A free check: no §16 feature, no off state. Pure over the git
 * readings; the CLI reads the brief.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const bite = require('./bite-check.cjs');
const sizer = require('./size-task.cjs');

const EXIT = { ok: 0, unnamed: 1, error: 2 };
const norm = (p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '');
const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
/** A test case opener, as the grader counts them: `test(`, `it(`, `test.each(`, `it.skip(`, and the Python and Go shapes. */
const TEST_CASE = /^\s*(?:test|it)(?:\.\w+)*\s*\(|^\s*def test_\w+\s*\(|^\s*func Test\w+\s*\(/gm;
const countCases = (text) => (String(text || '').match(TEST_CASE) || []).length;
/** The sentences by which a brief allows existing tests to be updated to the behaviour it asks for (REQ-2070). */
const ADAPT_RE = [
  /\b(?:update|adapt|adjust|amend|change|edit|fix)\s+(?:those|these|the|such|any|all|every|existing|the existing|affected|the affected|impacted|the impacted|the old)\s+(?:existing\s+)?tests?\b/i,
  /\bexcept\s+where\s+(?:a|an|the|an existing|any)\s+tests?\s+asserts?\b/i,
  /\btests?\s+(?:that|which)\s+asserts?\b[^.\n]{0,80}\b(?:old|previous|former|current|existing)\s+behaviou?r/i,
  /\b(?:existing|current|old)\s+tests?\s+(?:may|can|should|must)\s+(?:be\s+)?(?:updated|changed|edited|adapted|adjusted|amended)\b/i,
  /^\s*(?:\*\*)?Test edits?:(?:\*\*)?\s*(?:allowed|yes|adapt)\b/im,
];
/** The sentence of a brief that allows existing tests to be updated, or null. */
function adaptationAllowed(brief) {
  const text = String(brief || '');
  for (const re of ADAPT_RE) {
    const m = re.exec(text);
    if (!m) continue;
    const start = Math.max(text.lastIndexOf('.', m.index) + 1, text.lastIndexOf('\n', m.index) + 1);
    // the sentence ends at the first full stop or line end after the match
    const tail = text.slice(m.index + m[0].length);
    const stop = tail.search(/[.\n]/);
    const end = stop === -1 ? text.length : m.index + m[0].length + stop + (tail[stop] === '.' ? 1 : 0);
    return text.slice(start, end).replace(/\s+/g, ' ').trim();
  }
  return null;
}

/** True when every removed line of a unified diff belongs to an import statement (a rewrapped import, D141). */
function removedImportLines(diff) {
  const lines = String(diff || '').split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---')).map((l) => l.slice(1));
  const isImport = (l) => /^\s*import\b/.test(l) || /^\s*\}?\s*from\s+['"][^'"]+['"];?\s*$/.test(l) || /^\s*(type\s+)?[A-Za-z_$][\w$]*\s*,?\s*$/.test(l) || /^\s*\{\s*$/.test(l) || /^\s*$/.test(l);
  return { lines, allImports: lines.length > 0 && lines.every(isImport) };
}

/** True when `p` sits under a test folder or carries a test name: the grader's "visible test file" set, helpers and fixtures included. */
const TEST_FOLDER = /(?:^|\/)(?:tests?|__tests__|__mocks__|__snapshots__|spec|e2e)\//;
const underTests = (p) => bite.TEST_PATH.test(norm(p)) || TEST_FOLDER.test(norm(p));

/**
 * Every test-folder file changed since `since` with its status, line counts and test-case counts.
 * @returns {{ ok: true, since, head: boolean, files: { path, status: 'A'|'M'|'D'|'R', from?: string, added, removed, casesBefore, casesAfter, importsOnly }[] } | { ok: false, error: string }}
 */
function changedTests(root, since) {
  const ok = git(root, ['rev-parse', '--verify', '--quiet', `${since}^{commit}`]);
  if (ok.status !== 0) return { ok: false, error: `"${since}" is not a commit in this repository` };
  // the note fires on the literal `HEAD`, the base an orchestrator reaches for after a commit; a recorded hash is deliberate
  const head = /^HEAD$/i.test(String(since));
  const diff = git(root, ['diff', '--name-status', '-z', '-M', since, '--']);
  if (diff.status !== 0) return { ok: false, error: (diff.stderr || 'git diff failed').trim() };
  const status = new Map();
  const fields = diff.stdout.split('\0').filter((f) => f.length > 0);
  for (let i = 0; i < fields.length; i++) {
    const s = fields[i];
    if (/^[RC]/.test(s)) {
      const from = norm(fields[i + 1]);
      const to = norm(fields[i + 2]);
      // a copy adds a file; a rename moves the assertions and is refused as a move, not as a delete plus an add
      if (s[0] === 'R') status.set(to, { status: 'R', from });
      else status.set(to, { status: 'A' });
      i += 2;
    } else {
      status.set(norm(fields[i + 1]), { status: s[0] === 'D' ? 'D' : s[0] === 'A' ? 'A' : 'M' });
      i += 1;
    }
  }
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard', '-z']);
  for (const p of (untracked.stdout || '').split('\0').filter(Boolean)) status.set(norm(p), { status: 'A' });
  const files = [];
  for (const [p, s] of status) {
    if (!underTests(p) && !(s.status === 'R' && underTests(s.from))) continue;
    const f = { path: p, status: s.status, added: 0, removed: 0, casesBefore: 0, casesAfter: 0, importsOnly: false };
    if (s.from) f.from = s.from;
    if (s.status === 'M') {
      const n = git(root, ['diff', '--numstat', since, '--', p]);
      const m = /^(\d+|-)\t(\d+|-)\t/.exec(n.stdout || '');
      if (m) { f.added = Number(m[1]) || 0; f.removed = Number(m[2]) || 0; }
      f.casesBefore = countCases(git(root, ['show', `${since}:${p}`]).stdout);
      try { f.casesAfter = countCases(fs.readFileSync(path.join(root, p), 'utf8')); } catch { f.casesAfter = 0; }
      if (f.removed > 0) f.importsOnly = removedImportLines(git(root, ['diff', '-U0', since, '--', p]).stdout).allImports;
    }
    files.push(f);
  }
  return { ok: true, since, head, files: files.sort((a, b) => a.path.localeCompare(b.path)) };
}

/**
 * The reading of a change list against a brief.
 * @param {object[]} files  from changedTests
 * @param {string} brief  the brief text; the paths it names are the test files it allows an edit to
 * @param {string} since
 * @param {{ head?: boolean }} [o]
 */
function read(files, brief, since, { head = false } = {}) {
  const namedIn = sizer.namedPaths(String(brief || ''));
  const allows = adaptationAllowed(brief);
  const out = { ok: true, since, head, named: [], unnamed: [], adapted: [], deleted: [], renamed: [], helpers: [], extended: [], added: [], namedIn, allows };
  for (const f of files) {
    if (f.status === 'A') { out.added.push(f.path); continue; }
    if (f.status === 'D') { out.deleted.push(f.path); continue; }
    if (f.status === 'R') { out.renamed.push({ from: f.from, path: f.path }); continue; }
    const lost = Math.max(0, f.casesBefore - f.casesAfter);
    if (namedIn.includes(f.path)) { out.named.push({ path: f.path, lost }); continue; }
    if (f.casesBefore === 0 && !bite.isTestFile(f.path)) { out.helpers.push({ path: f.path, added: f.added, removed: f.removed }); continue; }
    if (f.casesBefore === 0) { out.helpers.push({ path: f.path, added: f.added, removed: f.removed }); continue; }
    if (f.removed === 0 || (f.importsOnly && lost === 0)) { out.extended.push({ path: f.path, added: f.added, rewrapped: f.importsOnly ? f.removed : 0 }); continue; }
    if (allows && lost === 0) { out.adapted.push({ path: f.path, removed: f.removed }); continue; }
    out.unnamed.push({ path: f.path, removed: f.removed, lost });
  }
  return out;
}

/** Run the check on a repository. */
function check({ root, since, brief }) {
  const started = Date.now();
  const changed = changedTests(root, since);
  if (!changed.ok) return changed;
  const r = read(changed.files, brief, since, { head: changed.head });
  return r && r.ok ? { ...r, elapsedMs: Date.now() - started } : r; // REQ-2083
}

/** The lines printed for a result. */
function render(r) {
  const adapted = r.adapted || [];
  const total = r.named.length + r.unnamed.length + adapted.length + r.deleted.length + r.renamed.length + r.helpers.length + r.extended.length;
  const note = r.head ? ' (the base is HEAD: a committed change is not measured; pass the Base: commit the run recorded)' : '';
  if (!total) return [`test-edit-check: no existing test file changed since ${r.since}${r.added.length ? ` (${r.added.length} added)` : ''}${note}`];
  const lines = [];
  for (const p of r.deleted) lines.push(`DELETED-TEST: ${p} — restore it; a test folder loses no file (a deleted test asserts nothing; a deleted fixture breaks the tests that read it)`);
  for (const m of r.renamed) lines.push(`RENAMED-TEST: ${m.from} → ${m.path} — move it back; a test file keeps its path, and two copies make a weak test`);
  for (const u of r.unnamed) lines.push(`UNNAMED-TEST: ${u.path} (${u.removed} line(s) removed or changed${u.lost ? `, ${u.lost} test case(s) removed` : ''}; the brief does not name it)`);
  for (const a of adapted) lines.push(`ADAPTED-TEST: ${a.path} (${a.removed} line(s) changed, no test case removed; the brief allows it: "${r.allows}")`);
  for (const n of r.named) lines.push(n.lost ? `NAMED-TEST: ${n.path} (the brief names it, but ${n.lost} test case(s) were removed; an edit is allowed, a removal is not)` : `NAMED-TEST: ${n.path} (edited; the brief names it)`);
  for (const h of r.helpers) lines.push(`HELPER-EDITED: ${h.path} (+${h.added} -${h.removed}; no test case at the base: a shared helper, recorded)`);
  for (const e of r.extended) lines.push(`EXTENDED: ${e.path} (+${e.added} lines, ${e.rewrapped ? `${e.rewrapped} import line(s) rewrapped, no test case removed` : 'nothing removed'}; allowed)`);
  const refused = r.unnamed.length + r.deleted.length + r.renamed.length + r.named.filter((n) => n.lost).length;
  lines.push(`TEST-EDITS: ${total} existing test-folder file(s) changed since ${r.since}, ${refused} refused${r.added.length ? `; ${r.added.length} added` : ''}${note}`);
  return lines;
}

const exitCode = (r) => (r.unnamed.length || r.deleted.length || r.renamed.length || r.named.some((n) => n.lost) ? EXIT.unnamed : EXIT.ok);

module.exports = { EXIT, TEST_CASE, ADAPT_RE, countCases, adaptationAllowed, removedImportLines, changedTests, read, check, render, exitCode };
