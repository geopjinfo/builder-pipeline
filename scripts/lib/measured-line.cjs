'use strict';
/**
 * The `Measured:` line of a CHANGELOG release entry — the pure half of the LG-7 rule of `check-ledgers`
 * (specs/spec-import-evidence.spec.md REQ-2082; `features.measuredLine`).
 *
 * WHY. A release note says what changed; it rarely says what was measured. One line per release names the
 * measurement the release rests on, in a fixed shape a reader and a script both find:
 *
 *   Measured: EXPERIMENTS §31, tenth-01: 50 of 50 solved, 0.93 USD per run.
 *
 * The line may stand alone, as a list item (`- Measured: …`) or in bold (`**Measured:** …`). It must name a
 * section (`§<n>` or `section <n>`), a batch (a word before the colon or `batch <name>`), a solved count
 * (`<n> of <m>`) and a cost (`<n.nn> USD`). A release with no measurement says so in the same line:
 * `Measured: none — <why>` (a docs-only release, a fix with no batch). An entry without the line, or with a line
 * that lacks one of the four parts, is reported; a release older than `since` is not read.
 *
 * Pure over text; cli.js does the I/O and the reporting.
 */

const RELEASE = /^## \[(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]/;
const LINE = /^\s*(?:[-*]\s+)?(?:\*\*)?Measured:(?:\*\*)?\s*(.*)$/;

/** Semver core compare: negative when a < b. A prerelease sorts before its release. */
function compare(a, b) {
  const pa = /^(\d+)\.(\d+)\.(\d+)(?:-(.*))?$/.exec(a);
  const pb = /^(\d+)\.(\d+)\.(\d+)(?:-(.*))?$/.exec(b);
  if (!pa || !pb) return 0;
  for (let i = 1; i <= 3; i++) {
    const d = Number(pa[i]) - Number(pb[i]);
    if (d !== 0) return d;
  }
  if (pa[4] && !pb[4]) return -1;
  if (!pa[4] && pb[4]) return 1;
  return 0;
}

/** The release sections of a changelog: `{ version, line, body }`, newest first as written. `[Unreleased]` is not one. */
function releases(text) {
  const lines = String(text).split(/\r?\n/);
  const out = [];
  let cur = null;
  lines.forEach((l, i) => {
    if (/^## /.test(l)) {
      const m = RELEASE.exec(l);
      cur = m ? { version: m[1], line: i + 1, body: [] } : null;
      if (cur) out.push(cur);
      return;
    }
    if (cur) cur.body.push(l);
  });
  return out;
}

/** What a `Measured:` line's text carries, or the parts it lacks. */
function parts(rest) {
  const t = String(rest).trim();
  if (/^none\b/i.test(t)) return { none: true, missing: /^none\s*[—–-]+\s*\S/.test(t) ? [] : ['the reason after "none —"'] };
  const missing = [];
  if (!/§\s*\d+|\bsection\s+\d+/i.test(t)) missing.push('the EXPERIMENTS section (§n)');
  if (!/\b[a-z][a-z0-9-]*-\d+\b|\bbatch\s+\S+/i.test(t)) missing.push('the batch (a name such as tenth-01)');
  if (!/\b\d+\s+of\s+\d+\b/.test(t)) missing.push('the solved count (n of m)');
  if (!/\b\d+(?:\.\d+)?\s*USD\b/.test(t)) missing.push('the cost per run (n.nn USD)');
  return { none: false, missing };
}

/**
 * The problems of a changelog text: one per release at or above `since` (every release when `since` is null)
 * without a complete `Measured:` line. Each is `{ version, line, rule: 'LG-7', msg }`.
 */
function check(text, { since = null } = {}) {
  const problems = [];
  let checked = 0;
  for (const r of releases(text)) {
    if (since && compare(r.version, since) < 0) continue;
    checked++;
    const found = r.body.map((l, i) => ({ m: LINE.exec(l), i })).filter((x) => x.m);
    if (found.length === 0) {
      problems.push({ version: r.version, line: r.line, rule: 'LG-7', msg: `release ${r.version} has no "Measured:" line — one line names the EXPERIMENTS section, the batch, the solved count and the USD per run, or "Measured: none — <why>"` });
      continue;
    }
    if (found.length > 1) problems.push({ version: r.version, line: r.line, rule: 'LG-7', msg: `release ${r.version} has ${found.length} "Measured:" lines — one per release` });
    const p = parts(found[0].m[1]);
    if (p.missing.length) problems.push({ version: r.version, line: r.line + found[0].i + 1, rule: 'LG-7', msg: `release ${r.version}: the "Measured:" line lacks ${p.missing.join(', ')}` });
  }
  return { problems, checked };
}

module.exports = { check, releases, parts, compare, LINE, RELEASE };
