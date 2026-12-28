'use strict';
/**
 * plan-approve — a person's approval of a run's plan as a file record (specs/plan-approval-scan.spec.md REQ-2076, D217).
 *
 * WHY. A plan approved in the chat leaves no record: the next session, the report gate and a batch grader cannot
 * tell an approved build from one that went ahead. The kit's spec ratification is a file for the same reason. So the
 * approval is `<paths.runs>/<key>/plan-approval.json`: who approved, which file, the hash of its text and when.
 * The file the record names is the run's `plan.md`, else its `brief.md` (on ADDITIVE the brief is the plan), else
 * what `--plan` names. The hash is sha256 over the text with line endings normalised, so a checkout that rewrites
 * line endings is not read as a changed plan.
 *
 * THE READING. `approved`: the record exists, names a file that exists and whose hash still matches. `stale`: the
 * file changed since. `missing`: no record. `no-plan`: nothing to approve in the folder. `no-run`: no such folder.
 * The foreground guard (hooks/claude-code/foreground-guard.cjs) carries the same reading in its own code — a hook
 * loads no new kit script — and tests/plan-approval-scan.test.mjs holds the two to the same hash.
 *
 * Exit 0 approved; 1 missing or stale; 2 a bad argument or no run folder; 3 not configured (the key off, on --check).
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const EXIT = { approved: 0, blocked: 1, error: 2, notConfigured: 3 };
const RECORD = 'plan-approval.json';
/** The files a record may name, in the order the command picks one when `--plan` is not given. */
const PLAN_FILES = ['plan.md', 'brief.md'];
const DEFAULT_TRACKS = ['FULL', 'ADDITIVE'];
/** A run key is one folder name under `paths.runs`. */
const RUN_KEY = /^[\w.-]+$/;
/** `Track: FULL — …` in state.md, as the router writes it. */
const TRACK_LINE = /^[\s>*_#-]*(?:\*\*)?\s*Track\s*:?\s*(?:\*\*)?\s*:?\s*`?([A-Z]+)\b/im;

/** sha256 of `text` with CRLF read as LF. */
const hashOf = (text) => crypto.createHash('sha256').update(String(text).replace(/\r\n/g, '\n')).digest('hex');

/** The run folder for `key` under `runs`, resolved against `root`; null for a key that is not one folder name. */
function runFolder(root, runs, key) {
  if (!RUN_KEY.test(String(key || ''))) return null;
  return path.join(path.resolve(root, runs), key);
}

/** The plan file of a run folder: plan.md, else brief.md; null when neither exists. */
function planFile(folder) {
  for (const name of PLAN_FILES) if (fs.existsSync(path.join(folder, name))) return name;
  return null;
}

/** The track a run folder records: state.md's `Track:` line, else handback.json's `track`; null when neither says. */
function trackOf(folder) {
  try {
    const m = TRACK_LINE.exec(fs.readFileSync(path.join(folder, 'state.md'), 'utf8'));
    if (m) return m[1].toUpperCase();
  } catch { /* no state.md */ }
  try {
    const h = JSON.parse(fs.readFileSync(path.join(folder, 'handback.json'), 'utf8'));
    if (h && typeof h.track === 'string') return h.track.toUpperCase();
  } catch { /* no handback.json */ }
  return null;
}

/**
 * The approval reading of a run folder.
 * @returns {{ status: 'approved'|'stale'|'missing'|'no-plan'|'no-run', record: object|null, file: string|null }}
 */
function reading(folder) {
  if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) return { status: 'no-run', record: null, file: null };
  let record = null;
  try { record = JSON.parse(fs.readFileSync(path.join(folder, RECORD), 'utf8')); } catch { record = null; }
  if (!record || typeof record !== 'object') {
    const file = planFile(folder);
    return { status: file ? 'missing' : 'no-plan', record: null, file };
  }
  const file = typeof record.file === 'string' && record.file ? record.file : planFile(folder);
  if (!file) return { status: 'no-plan', record, file: null };
  let text = null;
  try { text = fs.readFileSync(path.join(folder, file), 'utf8'); } catch { text = null; }
  if (text === null || record.sha256 !== hashOf(text)) return { status: 'stale', record, file };
  return { status: 'approved', record, file };
}

/**
 * Write the record for `folder`: `{ approver, file, sha256, approvedAt, track }`.
 * @param {string} folder   the run folder
 * @param {{ by: string, plan?: string|null, now?: Date }} opts
 * @returns {{ ok: true, record: object, path: string } | { ok: false, reason: string }}
 */
function approve(folder, { by, plan = null, now = new Date() }) {
  if (!by || !String(by).trim()) return { ok: false, reason: '--by <name> is required: the record names who approved' };
  if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) return { ok: false, reason: 'no run folder' };
  const file = plan ? String(plan).replace(/\\/g, '/') : planFile(folder);
  if (!file) return { ok: false, reason: `nothing to approve: no ${PLAN_FILES.join(' or ')} in the run folder (name a file with --plan)` };
  if (path.isAbsolute(file) || file.split('/').includes('..')) return { ok: false, reason: '--plan names a file inside the run folder, as a relative path' };
  let text;
  try { text = fs.readFileSync(path.join(folder, file), 'utf8'); } catch { return { ok: false, reason: `${file}: not found in the run folder` }; }
  const record = { approver: String(by).trim(), file, sha256: hashOf(text), approvedAt: now.toISOString(), track: trackOf(folder) };
  const out = path.join(folder, RECORD);
  fs.writeFileSync(out, `${JSON.stringify(record, null, 2)}\n`);
  return { ok: true, record, path: out };
}

/** The one line `--check` prints for a reading. */
function line(r) {
  if (r.status === 'approved') return `PLAN-APPROVAL: approved by ${r.record.approver} (${r.file}, ${r.record.approvedAt})`;
  if (r.status === 'stale') return `PLAN-APPROVAL: stale (${r.file} changed since ${r.record.approvedAt}; approve it again)`;
  if (r.status === 'missing') return `PLAN-APPROVAL: missing (${r.file} has no record; a person runs the plan-approve command)`;
  if (r.status === 'no-plan') return 'PLAN-APPROVAL: missing (no plan.md or brief.md in the run folder)';
  return 'PLAN-APPROVAL: no run folder';
}

/** True when `track` is one the key gates. */
const gated = (track, tracks = DEFAULT_TRACKS) => Boolean(track) && (Array.isArray(tracks) && tracks.length ? tracks : DEFAULT_TRACKS).map((t) => String(t).toUpperCase()).includes(String(track).toUpperCase());

module.exports = { EXIT, RECORD, PLAN_FILES, DEFAULT_TRACKS, TRACK_LINE, hashOf, runFolder, planFile, trackOf, reading, approve, line, gated };
