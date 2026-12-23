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
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_OPEN_HOURS = 12;
const SCOPES = ['run', 'project'];
const TRACKS = ['SOLO', 'SMALL', 'MEDIUM', 'FIX', 'ADDITIVE', 'FULL', 'PLATFORM', 'RULINGS'];
/** `Track: FIX — …`, `**Track:** ADDITIVE`, `Track: SMALL-equivalent …`: the label, then a track word. */
const TRACK_LINE = new RegExp(`^[\\s>*_-]*(?:\\*\\*)?\\s*Track\\s*:?\\s*(?:\\*\\*)?\\s*:?\\s*\`?(?:${TRACKS.join('|')})\\b`, 'im');
const PHASES_LINE = /^[\s>*_-]*(?:\*\*)?\s*Phases\s*:?\s*(?:\*\*)?\s*:?\s*\S/im;

const REQUIRED = [
  ['`Track: <TRACK> — <reason>` (SOLO, SMALL, MEDIUM, FIX, ADDITIVE, FULL, PLATFORM or RULINGS)', (m) => TRACK_LINE.test(m)],
  ['`Phases: …` (every phase once, as `run` or `skipped (<reason>)`)', (m) => PHASES_LINE.test(m)],
];

/** The text of the last assistant message in a Claude Code transcript (JSONL), or ''. */
function lastAssistantMessage(transcriptPath) {
  let text;
  try { text = fs.readFileSync(transcriptPath, 'utf8'); } catch { return ''; }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].trim()) continue;
    let entry;
    try { entry = JSON.parse(lines[i]); } catch { continue; }
    const message = entry && entry.type === 'assistant' ? entry.message : null;
    if (!message) continue;
    const content = message.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      const parts = content.filter((c) => c && c.type === 'text' && typeof c.text === 'string').map((c) => c.text);
      if (parts.length) return parts.join('\n');
    }
  }
  return '';
}

/** The open-run reading of the foreground guard, shared so both hooks agree on "a run is open". */
function openRuns(root, runs, openHours, now) {
  for (const p of [path.join(__dirname, 'foreground-guard.cjs')]) {
    if (fs.existsSync(p)) return require(p).openRuns(root, runs, openHours, now);
  }
  return [];
}

/**
 * @param {object} input     the hook input (`last_assistant_message`, `transcript_path`, `stop_hook_active`, `cwd`)
 * @param {object} settings  merged pipeline settings (`features.reportGate`, `paths.runs`)
 * @param {{ root?: string, now?: number }} [options]
 * @returns {{ block: false } | { block: true, reason: string }}
 */
function decide(input, settings, { root = process.cwd(), now = Date.now() } = {}) {
  if (!input || typeof input !== 'object') return { block: false };
  if (input.stop_hook_active === true) return { block: false };
  const feature = settings?.features?.reportGate;
  const state = feature?.state ?? 'experimental-off';
  if (!/^(on|experimental-on)$/.test(state)) return { block: false };
  const scope = SCOPES.includes(feature?.scope) ? feature.scope : 'run';
  let where = 'features.reportGate.scope is "project": every session of this checkout ends with the report header';
  if (scope === 'run') {
    const runs = String(settings?.paths?.runs ?? '.pipeline');
    const open = openRuns(root, runs, Number(feature?.openHours) > 0 ? Number(feature.openHours) : DEFAULT_OPEN_HOURS, now);
    if (!open.length) return { block: false };
    where = `a pipeline run is open (${path.relative(root, open[0].path).split(path.sep).join('/')}, written in the last openHours)`;
  }
  const message = typeof input.last_assistant_message === 'string' && input.last_assistant_message
    ? input.last_assistant_message
    : lastAssistantMessage(String(input.transcript_path || ''));
  const missing = REQUIRED.filter(([, test]) => !test(message)).map(([name]) => name);
  if (!missing.length) return { block: false };
  return {
    block: true,
    reason: `The run's last message must open with the report header (REQ-2007, REQ-2017): ${where}. Missing: ${missing.join('; ')}. Fill specs/module-report.template.md — its first two lines are the header — and end with it; a blocked run, an early stop and a Needs-a-human ending open the same way. Then stop.`,
  };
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

module.exports = { decide, lastAssistantMessage, TRACK_LINE, PHASES_LINE, REQUIRED, DEFAULT_OPEN_HOURS, SCOPES };
