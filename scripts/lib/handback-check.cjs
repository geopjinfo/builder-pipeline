'use strict';
/**
 * handback-check — the hand-back in one command (specs/pipeline-smart-4.spec.md REQ-2067, REQ-2068, D206).
 *
 * WHY. After a builder returns, the playbooks asked the orchestrator to run three checks and read three outputs. On
 * the third bed bite-check was skipped in 25 of 100 smart cells, and in one cell the orchestrator read `WEAK: 7` and
 * eight `UNNAMED-TEST:` lines and wrote MERGE-READY on the next line. Seven of those eight WEAK files were existing
 * tests adapted to the change, which pass at the base by construction, so the refusal had cried wolf. And no miss had
 * one sentence of the brief probed against the application: the checkers see test files, not behaviour. One command
 * that runs the three checks in one process, names what refuses, keeps the brief's literals and writes the walk the
 * orchestrator then does, is a reading an orchestrator can act on and a gate can require.
 *
 * THE READING. bite-check, test-edit-check and track-check through their `check()` functions, in this process, each
 * printing its own block. A `WEAK:` file that existed at the base is `ADAPTED: <file> (existed at <base>; …)` and does
 * not refuse: test-edit-check already reads an edit to an existing test (`ADAPTED-TEST:` when the brief allows the
 * update and no case was lost, REQ-2070; `UNNAMED-TEST:` otherwise). A weak case refuses as before (REQ-2064). The
 * brief's literals: each backtick span inside a finding block that is one token (no `/`, no space, three characters or
 * more, not a track word) and absent from the diff since the base is `LITERAL-MISSING: <x>`; it refuses only when the
 * brief carries a finding list (REQ-2056). The walk: `size-task`'s `expectedSentences` as a numbered list in
 * `<runs>/<key>/walk.md`, a sweep marked, plus one control item on FIX and ADDITIVE. The last line is `HANDBACK: clean`
 * or `HANDBACK: refused (<reasons>)`.
 *
 * Exit 0 clean; 1 refused; 2 a bad argument, an unknown base or no repository; 3 not configured (no test command: the
 * bite reading is missing, so the hand-back is never clean). A free check: no §16 feature, no off state. With `--run`
 * it writes `handback.json` and `walk.md` into the run folder and nothing else.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const bite = require('./bite-check.cjs');
const testEdits = require('./test-edit-check.cjs');
const track = require('./track-check.cjs');
const sizer = require('./size-task.cjs');

const EXIT = { clean: 0, refused: 1, error: 2, notConfigured: 3 };
/** The tracks whose walk carries the control item: the brief is a finding list or a change set with rows. */
const WALK_CONTROL_TRACKS = ['FIX', 'ADDITIVE', 'FULL', 'PLATFORM', 'RULINGS'];
const CONTROL_ITEM = 'control: one request to a URL the application does not route, with the lowest-privilege credential: the status equals the base\'s (read the base\'s not-found handler, or run the request on a worktree of the base); a status moved to 401 or 403 is a fail; no HTTP surface: `none (no HTTP surface) → — → pass`';
/** The tracks on which an ESCALATE reading refuses: below them the size is a floor the diff must hold. */
const ESCALATE_REFUSES = ['SOLO', 'SMALL', 'MEDIUM'];
/** A literal: one token, three characters or more, no path separator, not a number. */
const LITERAL = /`([^`\s/]{3,})`/g;
const NOT_LITERAL = new Set([...sizer.TRACKS, 'Human:', 'none', 'available', 'true', 'false', 'null'].map((x) => x.toLowerCase()));
/** A plain lower-case word in a code span (`curl`, `fix`, `viewer`) is prose, not an identifier the fix must carry. */
const PLAIN_WORD = /^[a-z]+$/;
/** A run key is one folder name under `paths.runs`. */
const RUN_KEY = /^[\w.-]+$/;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const carries = (text, word) => new RegExp(`(?<![\\w$])${escapeRe(word)}(?![\\w$])`).test(text);

const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });

/**
 * The quoted literals of a brief's finding blocks, in order of first appearance. Without a finding block, the
 * literals of the whole brief (recorded, never refused).
 */
function literalsOf(brief) {
  const body = String(brief || '');
  const starts = [...body.matchAll(/^[\s>*_#-]*(?:\*\*)?(?:finding|incident|defect|issue|problem|gap|bug|report|part|item|case)\s+\d+\b|^\s*\d+[.)]\s*\*\*/gim)].map((m) => m.index);
  const text = starts.length ? body.slice(starts[0]) : body;
  const out = [];
  for (const m of text.matchAll(LITERAL)) {
    const word = m[1];
    if (NOT_LITERAL.has(word.toLowerCase()) || PLAIN_WORD.test(word) || /^\d+$/.test(word) || /^-/.test(word) || out.includes(word)) continue;
    out.push(word);
  }
  return out;
}

/**
 * The literals the change does not carry. Carried: on an added line of the diff since the base, in an untracked file,
 * or anywhere in the current text of a changed file (a name the brief gives as the site of a fault need not appear in
 * the fix itself). Context lines, deleted lines and hunk headers do not count; neither do the brief and the run folder.
 */
function missingLiterals(root, since, literals, { exclude = [] } = {}) {
  if (!literals.length) return { ok: true, missing: [] };
  const pathspec = ['--', '.', ...exclude.filter(Boolean).map((p) => `:(exclude)${p}`)];
  const r = git(root, ['diff', since, ...pathspec]);
  if (r.status !== 0) return { ok: false, error: (r.stderr || 'git diff failed').trim(), missing: [] };
  const added = (r.stdout || '').split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n');
  const names = git(root, ['diff', '--name-only', since, ...pathspec]);
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard', '-z', ...pathspec]);
  const files = [...(names.stdout || '').split('\n'), ...(untracked.stdout || '').split('\0')].map((f) => f.trim()).filter(Boolean);
  const texts = [added];
  for (const f of files) {
    const abs = path.resolve(root, f);
    try { const st = fs.statSync(abs); if (st.isFile() && st.size < 4 * 1024 * 1024) texts.push(fs.readFileSync(abs, 'utf8')); } catch { /* deleted or unreadable: nothing to read */ }
  }
  const text = texts.join('\n');
  return { ok: true, missing: literals.filter((x) => !carries(text, x)) };
}

/** The case names of a test text: `test('x'`, `it("x"`, `def test_x`, `func TestX`. */
const CASE_NAME = /\b(?:test|it)(?:\.\w+)*\s*\(\s*(['"`])((?:(?!\1).)*)\1|\bdef\s+(test_\w+)|\bfunc\s+(Test\w+)/g;
const caseNames = (text) => [...String(text || '').matchAll(CASE_NAME)].map((m) => m[2] ?? m[3] ?? m[4]);

/** The cases a file holds now that it did not hold at the base, by name: a reflowed case is not an added one. */
function addedCases(root, since, file) {
  const base = git(root, ['show', `${since}:${file}`]);
  if (base.status !== 0) return 0;
  let now = '';
  try { now = fs.readFileSync(path.resolve(root, file), 'utf8'); } catch { return 0; }
  const before = new Set(caseNames(base.stdout));
  return caseNames(now).filter((n) => !before.has(n)).length;
}

/** The numbered items of a walk file: [{ n, text }]. */
function walkItems(text) {
  return [...String(text || '').matchAll(/^(\d+)\.\s+(.+)$/gm)].map((m) => ({ n: Number(m[1]), text: m[2] }));
}

/** The walk file's text for a brief and a track. */
function renderWalk(brief, trackName, since) {
  const items = sizer.expectedSentences(brief).map((s) => `${s.text}${s.sweep ? ' (sweep: enumerate the set from its source)' : ''} — finding ${s.finding}`);
  if (WALK_CONTROL_TRACKS.includes(String(trackName || '').toUpperCase())) items.push(CONTROL_ITEM);
  const lines = ['# Walk — one request or one focused test run per item, then `WALK n: <command> → <observed> → pass|fail` in the report (REQ-2068)', '', `Base: ${since}`, ''];
  items.forEach((text, i) => lines.push(`${i + 1}. ${text}`));
  if (!items.length) lines.push('(no expected-behaviour sentence in the brief: nothing to walk)');
  return { text: `${lines.join('\n')}\n`, count: items.length };
}

/**
 * Run the three checks and the literal reading.
 * @param {{ root: string, since: string, brief: string, briefPath?: string, command?: string|null, track?: string|null,
 *   medium?: number|null, solo?: number|null, shared?: string[], timeoutMs?: number, spawn?: Function }} o
 */
function check({ root, since, brief, briefPath = null, command = null, track: trackName = null, medium = null, solo = null, shared = [], runs = null, timeoutMs, spawn }) {
  const started = Date.now();
  if (git(root, ['rev-parse', '--verify', '--quiet', `${since}^{commit}`]).status !== 0) return { ok: false, error: `unknown base ${since}`, exit: EXIT.error };
  if (String(trackName || '').toUpperCase() === 'MEDIUM' && medium === null) medium = track.DEFAULT_MEDIUM_FILES;
  const reasons = [];
  let notConfigured = false;
  // 1. bite-check
  let biteResult;
  if (!command) {
    biteResult = { ok: false, notConfigured: true };
    notConfigured = true;
  } else {
    biteResult = bite.check({ root, since, command, ...(timeoutMs ? { timeoutMs } : {}), ...(spawn ? { spawn } : {}) });
    if (!biteResult.ok) return { ok: false, error: biteResult.error || 'bite-check failed', exit: EXIT.error };
  }
  const adapted = [];
  const weakFiles = [];
  const addedWeak = [];
  if (biteResult.ok) {
    for (const f of biteResult.weak || []) {
      if (git(root, ['cat-file', '-e', `${since}:${f}`]).status === 0) {
        adapted.push(f);
        // the whole file passes at the base, so every case the change added passes there too: those cases are weak
        const n = addedCases(root, since, f);
        if (n > 0) addedWeak.push({ file: f, added: n });
      } else weakFiles.push(f);
    }
    if (weakFiles.length) reasons.push(`${weakFiles.length} weak test file${weakFiles.length === 1 ? '' : 's'}`);
    const weakCaseCount = (biteResult.weakCases || []).length + addedWeak.reduce((a, x) => a + x.added, 0);
    if (weakCaseCount) reasons.push(`${weakCaseCount} weak case${weakCaseCount === 1 ? '' : 's'}`);
  }
  // 2. test-edit-check
  const edits = testEdits.check({ root, since, brief });
  if (!edits.ok) return { ok: false, error: edits.error || 'test-edit-check failed', exit: EXIT.error };
  if (testEdits.exitCode(edits) !== testEdits.EXIT.ok) reasons.push('a refused test edit');
  // 3. track-check
  const measured = track.check({ root, since, medium, solo, shared });
  if (!measured.ok) return { ok: false, error: measured.error || 'track-check failed', exit: EXIT.error };
  const escalates = /ESCALATE/.test(String(measured.track));
  if (escalates && ESCALATE_REFUSES.includes(String(trackName || '').toUpperCase())) reasons.push(`track-check escalates on ${String(trackName).toUpperCase()}`);
  // 4. the literals
  const literals = literalsOf(brief);
  const findings = sizer.findingsOf(brief);
  const missing = missingLiterals(root, since, literals, { exclude: [briefPath, runs].filter(Boolean) });
  if (!missing.ok) return { ok: false, error: missing.error, exit: EXIT.error };
  if (findings.list && missing.missing.length) reasons.push(`literal ${missing.missing.join(', ')}`);
  const verdict = notConfigured ? 'not configured' : reasons.length ? 'refused' : 'clean';
  // REQ-2083: the seconds the checks add, per check and in all (the literal reading rides in total)
  const elapsedMs = { bite: biteResult.ok ? biteResult.elapsedMs || 0 : 0, testEdits: edits.elapsedMs || 0, track: measured.elapsedMs || 0, total: Date.now() - started };
  return {
    ok: true,
    since,
    elapsedMs,
    brief: briefPath,
    track: trackName ? String(trackName).toUpperCase() : null,
    verdict,
    reasons,
    exit: notConfigured ? EXIT.notConfigured : reasons.length ? EXIT.refused : EXIT.clean,
    bite: biteResult.ok ? { files: biteResult.files, weak: weakFiles, adapted, addedWeak, bite: biteResult.bite, weakCases: biteResult.weakCases || [], cases: biteResult.cases || {} } : { notConfigured: true },
    testEdits: edits,
    trackReading: measured,
    literals: { quoted: literals, missing: missing.missing, refuse: findings.list },
  };
}

/** The lines printed for a result, the HANDBACK line last. */
function render(r, { walk = null } = {}) {
  const lines = [];
  if (r.bite.notConfigured) {
    lines.push('handback-check: bite-check not configured — no test command: pass --command "<test command> {files}" or set §16 commands.affected or commands.tier; the hand-back is not clean without the bite reading');
  } else {
    const b = { ...r.bite, weak: r.bite.weak, since: r.since };
    for (const f of r.bite.adapted) lines.push(`ADAPTED: ${f} (existed at ${r.since}; test-edit-check reads it)`);
    for (const x of r.bite.addedWeak || []) lines.push(`WEAK: ${x.file} › ${x.added} added case${x.added === 1 ? '' : 's'} pass at ${r.since} (the file passes at the base, so a case added to it does not bite)`);
    lines.push(...bite.render(b));
  }
  lines.push(...testEdits.render(r.testEdits));
  for (const line of String(track.render(r.trackReading)).split('\n')) lines.push(`TRACK: ${line}`);
  for (const x of r.literals.missing) lines.push(`LITERAL-MISSING: ${x} (the brief quotes it; the diff since ${r.since} does not carry it${r.literals.refuse ? '' : '; recorded, the brief has no finding list'})`);
  if (walk) lines.push(`WALK: ${walk.count} item${walk.count === 1 ? '' : 's'} (${walk.path})`);
  if (r.elapsedMs) {
    const sec = (ms) => `${(ms / 1000).toFixed(1)} s`;
    lines.push(`TIME: checks ${sec(r.elapsedMs.total)} (bite ${sec(r.elapsedMs.bite)}, test-edit ${sec(r.elapsedMs.testEdits)}, track ${sec(r.elapsedMs.track)})`);
  }
  lines.push(r.verdict === 'clean' ? 'HANDBACK: clean' : r.verdict === 'refused' ? `HANDBACK: refused (${r.reasons.join('; ')})` : `HANDBACK: not configured (no bite reading${r.reasons.length ? `; ${r.reasons.join('; ')}` : ''})`);
  return lines;
}

/** Write handback.json and walk.md into the run folder; returns the walk's path and count. */
function writeRun({ root, runs, key, result, brief }) {
  if (!RUN_KEY.test(String(key))) throw new Error(`run key ${key}: one folder name under ${runs}, no separator`);
  const folder = path.resolve(root, runs, key);
  fs.mkdirSync(folder, { recursive: true });
  const walk = renderWalk(brief, result.track, result.since);
  fs.writeFileSync(path.join(folder, 'walk.md'), walk.text);
  const { trackReading, testEdits: edits, ...rest } = result;
  fs.writeFileSync(path.join(folder, 'handback.json'), `${JSON.stringify({ ...rest, track: result.track, trackReading: { track: trackReading.track, reasons: trackReading.reasons, files: trackReading.files, modules: trackReading.modules }, testEdits: { refused: testEdits.exitCode(edits) !== testEdits.EXIT.ok, unnamed: edits.unnamed, adapted: edits.adapted || [], allows: edits.allows || null, deleted: edits.deleted, renamed: edits.renamed }, walkItems: walk.count, writtenAt: new Date().toISOString() }, null, 2)}\n`);
  return { path: path.join(runs, key, 'walk.md').split(path.sep).join('/'), count: walk.count };
}

module.exports = { EXIT, CONTROL_ITEM, WALK_CONTROL_TRACKS, RUN_KEY, literalsOf, missingLiterals, addedCases, walkItems, renderWalk, check, render, writeRun };
