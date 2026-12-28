#!/usr/bin/env node
/**
 * Stop hook — the run's last message opens with `Track:` and `Phases:`, or the session continues. CLAUDE CODE ONLY.
 *
 * WHY. The report header is the pipeline's one machine-readable line (REQ-2007, REQ-2017): the benchmark harness, the
 * experimental keys and a person skimming a run all read the track from it. On the fourth bed 25 to 34 of 50 kit runs
 * per arm ended with no `Track:` line at all, with the rule written in the skill. A `Stop` hook reads the last message
 * as the session ends and holds the stop until the two lines are there; the session sees the reason and adds them.
 *
 * THE RULE. With `features.reportGate` on, while a pipeline run is open (a file in a `<paths.runs>/<key>/` folder
 * written in the last `openHours`, as the foreground guard reads it; or always, with `scope: "project"`), the last
 * assistant message must carry a `Track: <TRACK>` line and a `Phases:` line. A missing line is
 * `{ "decision": "block", "reason": "…" }` on stdout naming REQ-2007 and the missing lines. `stop_hook_active` true
 * (the session already continued once for this hook), the key off, no trusted profile, no open run (scope `run`) or
 * a failure in the hook passes. The last message comes from `last_assistant_message`; without it, from the last
 * assistant entry of `transcript_path`. Copied, never armed: a person adds the `Stop` entry
 * (adapters/claude-code.md § Settings).
 *
 * THREE MORE READINGS (specs/pipeline-smart-4.spec.md AM-28, D206). A seat still running: `background_tasks` lists a
 * `subagent` whose status is running, and the stop is blocked on every stop, `stop_hook_active` or not, because the
 * run is not done until the seat's result arrived and the hand-back ran (REQ-2034; six third-bed cells ended that way
 * and three missed). The hand-back file: when the open run's folder holds `handback.json`, the last message must carry
 * `HANDBACK: clean`, or `HANDBACK: refused` with a `Needs a human` row (a third-bed cell wrote MERGE-READY over
 * `WEAK: 7`). The walk: when the folder holds `walk.md`, the message must carry one `WALK n:` line per numbered item.
 * These two pass on the second stop as the header does, with one exception (REQ-2073, D213): a `HANDBACK: refused`
 * verdict without a literal `Needs a human` row is blocked on the second stop too, at most ROW_BLOCKS times per run
 * (counted in `<run>/report-gate.json`), because on the full bed two of three refusals reached the report as prose
 * ("a human needs to accept …") once the first continuation had been spent on the header.
 *
 * THE PLAN APPROVAL (specs/plan-approval-scan.spec.md REQ-2076, D217; `features.planApproval`, off). With the key
 * on and the open run's `Track:` (state.md, else handback.json) in `tracks`, a run whose plan has no record, or whose
 * record no longer matches the plan, ends only with a `Needs a human` row that names the plan approval. The reading
 * is the foreground guard's `approval`; it passes on the second stop as the header does.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_OPEN_HOURS = 12;
/** How many stops after the first may be blocked for a refused verdict without its `Needs a human` row (REQ-2073). */
const ROW_BLOCKS = 2;
const ROW_SHAPE = 'a `Needs a human` row: a table row `| Needs a human | <reason> |` or a line `Needs a human: <reason>`, the three words literally (prose such as "a human needs to accept" is not the row)';
const SCOPES = ['run', 'project'];
const TRACKS = ['SOLO', 'SMALL', 'MEDIUM', 'FIX', 'ADDITIVE', 'FULL', 'PLATFORM', 'RULINGS'];
/** `Track: FIX — …`, `**Track:** ADDITIVE`, `## Track: SMALL-equivalent …`: the label, a colon, then a track word. */
const TRACK_LINE = new RegExp(`^[\\s>*_#-]*(?:\\*\\*)?\\s*Track\\s*(?::\\s*(?:\\*\\*)?|(?:\\*\\*)\\s*:)\\s*\`?(?:${TRACKS.join('|')})\\b`, 'im');
const PHASES_LINE = /^[\s>*_#-]*(?:\*\*)?\s*Phases\s*(?::\s*(?:\*\*)?|(?:\*\*)\s*:)\s*\S/im;
/** How much of the transcript's tail is read; a run's last message sits there, and a long session is tens of MB. */
const TAIL_BYTES = 512 * 1024;

const REQUIRED = [
  ['`Track: <TRACK> — <reason>` (SOLO, SMALL, MEDIUM, FIX, ADDITIVE, FULL, PLATFORM or RULINGS)', (m) => TRACK_LINE.test(m)],
  ['`Phases: …` (every phase once, as `run` or `skipped (<reason>)`)', (m) => PHASES_LINE.test(m)],
];

/** The tail of a file as text: the last `bytes`, or the whole file when shorter; '' when unreadable. */
function tailOf(file, bytes) {
  let fd = null;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const text = buf.toString('utf8');
    // a cut through the first line leaves a partial JSON line: drop it
    return start > 0 ? text.slice(text.indexOf('\n') + 1) : text;
  } catch {
    return '';
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

/**
 * The text of the last assistant message in a Claude Code transcript (JSONL), or ''. Claude Code writes one line per
 * content block, every line of one message sharing `message.id`, so the message is every trailing assistant line with
 * the last line's id, joined in order. A sidechain line (a subagent's turn) is not the session's message: skipped.
 */
function lastAssistantMessage(transcriptPath) {
  const text = tailOf(transcriptPath, TAIL_BYTES);
  if (!text) return '';
  const lines = text.split('\n');
  const parts = [];
  let id = null;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].trim()) continue;
    let entry;
    try { entry = JSON.parse(lines[i]); } catch { continue; }
    if (!entry || entry.isSidechain === true) continue;
    const message = entry.type === 'assistant' ? entry.message : null;
    if (!message) { if (parts.length) break; continue; }
    const thisId = message.id ?? null;
    if (parts.length && (id === null || thisId !== id)) break;
    id = thisId;
    const content = message.content;
    if (typeof content === 'string') parts.unshift(content);
    else if (Array.isArray(content)) for (const c of content.slice().reverse()) if (c && c.type === 'text' && typeof c.text === 'string') parts.unshift(c.text);
    if (id === null && parts.length) break;
  }
  return parts.join('\n');
}

/** The foreground guard beside this hook, or null: both hooks read "a run is open" and the plan approval the same way. */
function guard() {
  const p = path.join(__dirname, 'foreground-guard.cjs');
  return fs.existsSync(p) ? require(p) : null;
}

/** The open-run reading of the foreground guard, shared so both hooks agree on "a run is open". */
function openRuns(root, runs, openHours, now) {
  const g = guard();
  if (g) return g.openRuns(root, runs, openHours, now);
  process.stderr.write('report-gate: foreground-guard.cjs is missing beside this hook; scope "run" never blocks\n');
  return [];
}

/** `Track: FULL — …` in state.md, as the router writes it. */
const STATE_TRACK = /^[\s>*_#-]*(?:\*\*)?\s*Track\s*(?::\s*(?:\*\*)?|(?:\*\*)\s*:)\s*`?([A-Za-z]+)\b/im;
/** The track a run folder records: state.md's `Track:` line, else handback.json's `track`; null when neither says. */
function trackOf(folder) {
  try {
    const m = STATE_TRACK.exec(fs.readFileSync(path.join(folder, 'state.md'), 'utf8'));
    if (m) return m[1].toUpperCase();
  } catch { /* no state.md */ }
  try {
    const h = JSON.parse(fs.readFileSync(path.join(folder, 'handback.json'), 'utf8'));
    if (h && typeof h.track === 'string') return h.track.toUpperCase();
  } catch { /* no handback.json */ }
  return null;
}

/**
 * What the plan approval asks of the message (REQ-2076): with the key on and the run's track gated, a missing or
 * stale record needs a `Needs a human` row that names the plan approval. [] when nothing is missing.
 */
function approvalReading(folder, message, settings) {
  const feature = settings?.features?.planApproval;
  if (!/^(on|experimental-on)$/.test(String(feature?.state ?? 'off'))) return [];
  const g = guard();
  if (!g || typeof g.approval !== 'function') return [];
  const track = trackOf(folder);
  if (!track || !g.approvalTracks(feature).includes(track)) return [];
  const r = g.approval(folder);
  if (r.status === 'approved' || r.status === 'no-plan' || r.status === 'no-run') return [];
  if (NEEDS_HUMAN.test(message) && /approv/i.test(message)) return [];
  const why = r.status === 'stale' ? `${r.file} changed since its record` : `${r.file} has no record`;
  return [`a \`Needs a human\` row naming the plan approval: the run is ${track} and ${why} (features.planApproval, REQ-2076); a person runs the plan-approve command (run plan-approve ${path.basename(folder)} --by <name>) and the run resumes`];
}

/**
 * @param {object} input     the hook input (`last_assistant_message`, `transcript_path`, `stop_hook_active`, `cwd`)
 * @param {object} settings  merged pipeline settings (`features.reportGate`, `paths.runs`)
 * @param {{ root?: string, now?: number }} [options]
 * @returns {{ block: false } | { block: true, reason: string }}
 */
function decide(input, settings, { root = process.cwd(), now = Date.now() } = {}) {
  if (!input || typeof input !== 'object') return { block: false };
  const feature = settings?.features?.reportGate;
  const state = feature?.state ?? 'experimental-off';
  if (!/^(on|experimental-on)$/.test(state)) return { block: false };
  const scope = SCOPES.includes(feature?.scope) ? feature.scope : 'run';
  const runs = String(settings?.paths?.runs ?? '.pipeline');
  const open = openRuns(root, runs, Number(feature?.openHours) > 0 ? Number(feature.openHours) : DEFAULT_OPEN_HOURS, now);
  if (scope === 'run' && !open.length) return { block: false };
  // a seat still running blocks every stop of a run: the session waits for its result (AM-28, REQ-2034)
  const running = runningSeats(input.background_tasks);
  if (running.length) {
    return {
      block: true,
      reason: `A seat is still running (${running.join(', ')}): a run never ends its turn while a seat runs (REQ-2034). Wait for the seat's result in this turn, run the hand-back command on its return, then write the report. Do not end the turn, schedule a timer or write "waiting for the builder".`,
    };
  }
  // the hand-back files are read from the open run in both scopes; scope "project" only widens when the header is required
  const folder = open.length ? path.dirname(open[0].path) : null;
  if (input.stop_hook_active === true) {
    // REQ-2073: the one reading that holds past the first continuation, a bounded number of times
    const text = typeof input.last_assistant_message === 'string' && input.last_assistant_message ? input.last_assistant_message : lastAssistantMessage(String(input.transcript_path || ''));
    if (folder && text && refusedWithoutRow(folder, text) && countRowBlock(folder)) {
      return { block: true, reason: `The report quotes \`HANDBACK: refused\` without ${ROW_SHAPE} (REQ-2067, REQ-2073). Send one more message with the report header, the \`HANDBACK:\` line and one \`Needs a human\` row per refused reason, then stop. A refusal is never read as a pass.` };
    }
    return { block: false };
  }
  const where = scope === 'run'
    ? `a pipeline run is open (${path.relative(root, open[0].path).split(path.sep).join('/')}, written in the last openHours)`
    : 'features.reportGate.scope is "project": every session of this checkout ends with the report header';
  const message = typeof input.last_assistant_message === 'string' && input.last_assistant_message
    ? input.last_assistant_message
    : lastAssistantMessage(String(input.transcript_path || ''));
  // nothing to read (no message and no transcript) is a reason the session cannot act on: the failure rule passes
  if (!message) return { block: false };
  const missing = REQUIRED.filter(([, test]) => !test(message)).map(([name]) => name);
  if (missing.length) {
    return {
      block: true,
      reason: `Your previous message ended without the report header (REQ-2007, REQ-2017): ${where}. Missing: ${missing.join('; ')}. Send one more message that begins with the two lines \`Track: <TRACK> — <reason>\` and \`Phases: …\` (the first two lines of the module-report template), then stop. A blocked run, an early stop and a Needs-a-human ending open the same way. If this turn ran no pipeline work, repeat the header of the run's report as it stands.`,
    };
  }
  const extra = folder ? [...handbackReadings(folder, message), ...approvalReading(folder, message, settings)] : [];
  if (!extra.length) return { block: false };
  return {
    block: true,
    reason: `The report is missing what the run's files ask for (REQ-2067, REQ-2068, REQ-2076): ${extra.join('; ')}. Send one more message with the report header and the missing lines, then stop.`,
  };
}

/** The ids of the background subagents still running, as the Stop input lists them; [] when none or no list. */
function runningSeats(tasks) {
  if (!Array.isArray(tasks)) return [];
  // an entry without a status is not read as running: a malformed list must not block every stop until the wall cap
  return tasks.filter((t) => t && t.type === 'subagent' && typeof t.status === 'string' && /^(running|pending|started)$/i.test(t.status)).map((t) => String(t.agent_type || t.id || 'subagent'));
}

/** `HANDBACK: clean` or `HANDBACK: refused (…)` in a message. */
const HANDBACK_LINE = /^[\s>*_#-]*(?:\*\*)?\s*HANDBACK:\s*(clean|refused)\b/im;
const NEEDS_HUMAN = /\bNeeds a human\b/i;
/** `WALK n:` lines, as the FIX and ADDITIVE playbooks ask the report to carry them (REQ-2068). */
const WALK_LINE = /^[\s>*_#-]*(?:\*\*)?\s*WALK\s+(\d+)\s*:/gim;
/** The numbered items of walk.md. */
const WALK_ITEM = /^(\d+)\.\s+\S/gm;

/**
 * What the run folder's hand-back files ask of the message: a `HANDBACK:` line when `handback.json` exists (a refused
 * verdict also needs a `Needs a human` row), and a `WALK n:` line per item when `walk.md` exists. Each missing piece is
 * one string; [] when nothing is missing or the folder has neither file.
 */
function handbackReadings(folder, message) {
  const missing = [];
  let handback = null;
  try { handback = JSON.parse(fs.readFileSync(path.join(folder, 'handback.json'), 'utf8')); } catch { handback = null; }
  if (handback && typeof handback === 'object') {
    const m = HANDBACK_LINE.exec(message);
    const refused = String(handback.verdict || '').toLowerCase() === 'refused';
    if (!m) missing.push('the `HANDBACK: clean` or `HANDBACK: refused (<reasons>)` line of the hand-back command, quoted');
    else if (refused && m[1].toLowerCase() !== 'refused') missing.push('the hand-back file reads `refused`: quote `HANDBACK: refused (<reasons>)` with a `Needs a human` row per reason, or run the hand-back command again until it is clean (a refusal is never read as a pass)');
    else if (m[1].toLowerCase() === 'refused' && !NEEDS_HUMAN.test(message)) missing.push(`${ROW_SHAPE} for each refused reason, or the hand-back made clean (a refusal is never read as a pass)`);
  }
  let walk = '';
  try { walk = fs.readFileSync(path.join(folder, 'walk.md'), 'utf8'); } catch { walk = ''; }
  if (walk) {
    const items = [...walk.matchAll(WALK_ITEM)].map((x) => Number(x[1]));
    const seen = new Set([...message.matchAll(WALK_LINE)].map((x) => Number(x[1])));
    const absent = items.filter((n) => !seen.has(n));
    if (absent.length) missing.push(`a \`WALK n: <command> → <observed> → pass|fail\` line for item${absent.length === 1 ? '' : 's'} ${absent.map((n) => `WALK ${n}`).join(', ')} of walk.md`);
  }
  return missing;
}

/** True when the run's handback.json reads refused and the message quotes a refused verdict without the literal row (REQ-2073). */
function refusedWithoutRow(folder, message) {
  let handback = null;
  try { handback = JSON.parse(fs.readFileSync(path.join(folder, 'handback.json'), 'utf8')); } catch { return false; }
  if (!handback || String(handback.verdict || '').toLowerCase() !== 'refused') return false;
  const m = HANDBACK_LINE.exec(message);
  return Boolean(m && m[1].toLowerCase() === 'refused' && !NEEDS_HUMAN.test(message));
}

/** Counts a row block in `<run>/report-gate.json`; true while the count stays within ROW_BLOCKS, false (no block) past it or on a write error. */
function countRowBlock(folder) {
  const file = path.join(folder, 'report-gate.json');
  let state = {};
  try { state = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { state = {}; }
  const n = Number(state.rowBlocks) || 0;
  if (n >= ROW_BLOCKS) return false;
  try { fs.writeFileSync(file, `${JSON.stringify({ ...state, rowBlocks: n + 1 }, null, 2)}\n`); } catch { return false; }
  return true;
}

function trustLib() {
  for (const p of [path.join(__dirname, 'hook-trust.cjs'), path.join(__dirname, 'claude-code', 'hook-trust.cjs')]) if (fs.existsSync(p)) return require(p);
  throw new Error('hook-trust.cjs not found');
}

/** The profile loader, only when it matches HEAD (hook-trust.cjs); otherwise null and the hook passes. */
function loadProfile(root) {
  try {
    const r = trustLib().load(root, __dirname, 'profile.cjs');
    return r.ok ? r.module : null;
  } catch {
    return null;
  }
}

if (require.main === module) {
  let result = { block: false };
  try {
    const input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
    const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
    const profile = loadProfile(root);
    if (profile) result = decide(input, profile.load(root).settings, { root });
  } catch {
    result = { block: false };
  }
  if (result.block) process.stdout.write(`${JSON.stringify({ decision: 'block', reason: result.reason })}\n`);
  process.exit(0);
}

module.exports = { decide, lastAssistantMessage, runningSeats, handbackReadings, approvalReading, trackOf, refusedWithoutRow, countRowBlock, TRACK_LINE, PHASES_LINE, HANDBACK_LINE, REQUIRED, DEFAULT_OPEN_HOURS, ROW_BLOCKS, SCOPES };
