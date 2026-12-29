#!/usr/bin/env node
/**
 * PreToolUse hook (matcher `ScheduleWakeup|CronCreate|Monitor|Task|Agent`) — a pipeline run waits for no timer, and
 * no seat runs in the background. CLAUDE CODE ONLY.
 *
 * WHY. The foreground rule (specs/pipeline-sizing.spec.md REQ-2004) says every seat returns in the same step and no
 * timer, wake-up or sleep waits for one. The rule is in the skill text, and the benchmark still measured 9 of 50 runs
 * on the harder bed that scheduled a wake-up (specs/pipeline-cost-2.spec.md REQ-2022). Those runs took 19.7 minutes
 * against 3 to 15 for the same tracks, and their last message was the timer's reply, so the report was lost. A rule
 * that a hook enforces is not forgotten.
 *
 * THE RULE. While a pipeline run is open, the orchestrator may not call a timer tool. A run is open when any file
 * directly under `<paths.runs>/<key>/` (state.md, run.jsonl, plan.md, the brief) was written in the last `openHours`
 * (default 12). The first batch (round-one, D152) read `state.md` alone and let 5 of 9 timer calls through: a SMALL run
 * writes no state.md and a FULL run writes it late. `features.foregroundGuard.scope` is `run` (the default) or
 * `project`: with `project` the hook denies the timer tools whenever the key is on, run or no run — the shape for a
 * checkout whose sessions exist to run the pipeline. The hook denies the call and names the rule; the orchestrator
 * dispatches the seat and waits for its return instead.
 *
 * THE SECOND RULE (specs/pipeline-cost-4.spec.md REQ-2033). The third bed's one kit miss (E-T43-s1) passed every hidden
 * test: the session dispatched the builder with `run_in_background: true`, ended its turn "waiting for its completion
 * notice", and the run closed with the work half-applied. No timer was called, so the first rule could not see it.
 * A `Task` or `Agent` call (the dispatch tool, under its older and newer name) with `run_in_background` true is denied
 * under the same reading as a timer: while a run is open, or always with `scope: project`. A foreground dispatch passes.
 *
 * THE THIRD RULE (specs/pipeline-smart-4.spec.md AM-26, D205). A dispatch that leaves `run_in_background` out takes the
 * host's default, and with nothing configured a subagent spawned from the main conversation starts in the background.
 * On the third bed 96 of 113 smart dispatches wrote the flag as false and none ran in the background; the 17 that left
 * it out all did, and the headless session stopped six of them 600 seconds after the orchestrator's last turn. With the
 * key on, every `Task` or `Agent` input without the flag is answered with `updatedInput` carrying
 * `run_in_background: false` (PreToolUse `hookSpecificOutput`), run open or not: the answer only pins the foreground
 * default the rule already asks for. A true flag is still denied.
 *
 * THE FOURTH RULE (specs/plan-approval-scan.spec.md REQ-2076, D217; `features.planApproval`, off). A plan approved in
 * the chat leaves no record. With the key on, a `Task` or `Agent` dispatch of `module-builder` whose prompt carries
 * `TRACK:` with one of `tracks` (FULL, ADDITIVE) is denied while the run it names (the folder of its `PLAN-PATH` or
 * `BRIEF-PATH`, else the newest open run) has no `plan-approval.json` whose hash still matches the plan (plan.md,
 * else brief.md). The record is written by `run plan-approve <key> --by <name>` and by nothing else. The reading is
 * in this file — a hook loads no new kit script — and scripts/lib/plan-approve.cjs carries the same hash.
 *
 * THE SEAT EVENT (specs/event-channel.spec.md REQ-2092, D238; `features.eventBus` on, `seatEvents` not false). An allowed
 * dispatch with a `subagent_type` is recorded as one `seat.dispatch` line in `<run folder>/events.jsonl` of the run the
 * dispatch names (PLAN-PATH or BRIEF-PATH, else the newest open run), with the seat, the track and the brief path. The
 * hook writes it, so no seat ever writes a log line about itself; a write failure changes nothing about the verdict.
 *
 * Protocol: stdin JSON; exit 2 with the reason on stderr blocks the call; exit 0 allows it, with the updated input as
 * `{ "hookSpecificOutput": { "hookEventName": "PreToolUse", "updatedInput": … } }` on stdout when the flag is set. A
 * failure in the hook allows the call. The feature key `features.foregroundGuard` gates it: off, or no trusted profile, means the hook
 * passes. Arming is a person's deliberate act: copy this file and `hook-trust.cjs` to `.claude/hooks/` and add the
 * `PreToolUse` entry running `node .claude/hooks/foreground-guard.cjs` (adapters/claude-code.md § Settings).
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const TIMER_TOOLS = ['ScheduleWakeup', 'CronCreate', 'Monitor'];
/** The seat dispatch tool: `Task` in older Claude Code releases, `Agent` in newer ones. */
const DISPATCH_TOOLS = ['Task', 'Agent'];
const DEFAULT_OPEN_HOURS = 12;

const SCOPES = ['run', 'project'];
/** The plan approval (REQ-2076): the record file, the files it may name, the tracks the key gates by default. */
const APPROVAL_RECORD = 'plan-approval.json';
const PLAN_FILES = ['plan.md', 'brief.md'];
const DEFAULT_APPROVAL_TRACKS = ['FULL', 'ADDITIVE'];
const BUILDER_SEAT = /module-builder/i;
/** `TRACK: FULL` in the fixed dispatch header (MODULE / TRACK / PLAN-PATH / BOARD-PATH / BRIEF-PATH / …). */
const TRACK_FIELD = /^[\s>*_#-]*(?:\*\*)?\s*TRACK\s*(?::\s*(?:\*\*)?|(?:\*\*)\s*:)\s*`?([A-Za-z]+)\b/im;
const RUN_PATH_FIELD = /^[\s>*_#-]*(?:\*\*)?\s*(?:PLAN-PATH|BRIEF-PATH)\s*(?::\s*(?:\*\*)?|(?:\*\*)\s*:)\s*`?([^\s`]+)/gim;

/**
 * The runs under the runs folder with a file written in the last `openHours`, newest first: { key, path, mtimeMs }
 * where `path` is the newest file (state.md, run.jsonl, plan.md, a brief — anything directly in the run folder).
 */
function openRuns(root, runs, openHours, now = Date.now()) {
  const dir = path.resolve(root, runs);
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const folder = path.join(dir, e.name);
    let files = [];
    try { files = fs.readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile()); } catch { continue; }
    let newest = null;
    for (const f of files) {
      let st;
      try { st = fs.statSync(path.join(folder, f.name)); } catch { continue; }
      if (!newest || st.mtimeMs > newest.mtimeMs) newest = { key: e.name, path: path.join(folder, f.name), mtimeMs: st.mtimeMs };
    }
    if (newest && now - newest.mtimeMs <= openHours * 3600 * 1000) out.push(newest);
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

/** sha256 of `text` with CRLF read as LF — the same hash scripts/lib/plan-approve.cjs writes. */
const hashOf = (text) => require('node:crypto').createHash('sha256').update(String(text).replace(/\r\n/g, '\n')).digest('hex');

/**
 * The approval reading of a run folder (REQ-2076): `approved` (a record whose hash matches its file), `stale` (the
 * file changed since), `missing` (no record), `no-plan` (nothing to approve), `no-run` (no such folder).
 */
function approval(folder) {
  if (!folder || !fs.existsSync(folder)) return { status: 'no-run', record: null, file: null };
  let record = null;
  try { record = JSON.parse(fs.readFileSync(path.join(folder, APPROVAL_RECORD), 'utf8')); } catch { record = null; }
  const present = PLAN_FILES.find((n) => fs.existsSync(path.join(folder, n))) || null;
  if (!record || typeof record !== 'object') return { status: present ? 'missing' : 'no-plan', record: null, file: present };
  const file = typeof record.file === 'string' && record.file ? record.file : present;
  if (!file) return { status: 'no-plan', record, file: null };
  let text = null;
  try { text = fs.readFileSync(path.join(folder, file), 'utf8'); } catch { text = null; }
  return { status: text !== null && record.sha256 === hashOf(text) ? 'approved' : 'stale', record, file };
}

/** The tracks `features.planApproval.tracks` gates, upper-cased; the default when the list is absent or empty. */
function approvalTracks(feature) {
  const list = Array.isArray(feature?.tracks) ? feature.tracks.map((t) => String(t).toUpperCase()).filter(Boolean) : [];
  return list.length ? list : DEFAULT_APPROVAL_TRACKS;
}

/**
 * The run a builder dispatch names: the folder of its PLAN-PATH or BRIEF-PATH when that folder exists under the runs
 * folder, else the newest open run; null when neither.
 */
function dispatchRun(prompt, root, runs, openHours, now) {
  const runsDir = path.resolve(root, runs);
  for (const m of String(prompt).matchAll(RUN_PATH_FIELD)) {
    const folder = path.resolve(root, path.dirname(m[1]));
    if (folder.startsWith(runsDir + path.sep) && fs.existsSync(folder)) return folder;
  }
  const open = openRuns(root, runs, openHours, now);
  return open.length ? path.dirname(open[0].path) : null;
}

/**
 * The plan-approval reading of a dispatch (REQ-2076): { block: false } unless the key is on, the seat is the builder,
 * the header's TRACK is a gated one and the run has no approved record.
 */
function approvalDecision(input, settings, root, now) {
  const feature = settings?.features?.planApproval;
  if (!/^(on|experimental-on)$/.test(String(feature?.state ?? 'off'))) return { block: false };
  const ti = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
  const seat = `${ti.subagent_type ?? ''} ${ti.description ?? ''}`;
  if (!BUILDER_SEAT.test(seat)) return { block: false };
  const prompt = typeof ti.prompt === 'string' ? ti.prompt : '';
  const track = TRACK_FIELD.exec(prompt);
  if (!track || !approvalTracks(feature).includes(track[1].toUpperCase())) return { block: false };
  const runs = String(settings?.paths?.runs ?? '.pipeline');
  const openHours = Number(settings?.features?.foregroundGuard?.openHours) > 0 ? Number(settings.features.foregroundGuard.openHours) : DEFAULT_OPEN_HOURS;
  const folder = dispatchRun(prompt, root, runs, openHours, now);
  if (!folder) return { block: false }; // no run to read: the rule has nothing to hold, and a hook never blocks on a guess
  const r = approval(folder);
  if (r.status === 'approved' || r.status === 'no-run') return { block: false };
  const key = path.basename(folder);
  const why = r.status === 'stale' ? `${r.file} changed since the record was written` : r.status === 'missing' ? `${r.file} has no record` : 'the run folder holds no plan.md or brief.md';
  return {
    block: true,
    reason: `Blocked ${input.tool_name} (module-builder, TRACK: ${track[1].toUpperCase()}): the run ${key} has no approved plan — ${why} (features.planApproval, REQ-2076).\n  A person approves the plan with the plan-approve command: run plan-approve ${key} --by <name>. Until then dispatch no builder; on Human: none, end the run with a \`Needs a human\` row naming the plan approval.`,
  };
}

/**
 * @param {object} input     the hook input (`tool_name`, `tool_input`, `cwd`, …)
 * @param {object} settings  merged pipeline settings (`features.foregroundGuard`, `paths.runs`)
 * @param {{ root?: string, now?: number }} [options]
 * @returns {{ block: false, update?: object } | { block: true, reason: string }}  `update` is the dispatch input with
 *   `run_in_background: false` set (AM-26), returned for every allowed dispatch that left the flag out while the key is on
 */
/**
 * One line in the run's own events.jsonl (REQ-2092): the bus envelope, one open-append-close, mode 0600. Never
 * throws and never touches the verdict. The hook carries its own appender: a hook loads no new kit script.
 */
function seatEvent(folder, kind, data, settings, proc) {
  try {
    const f = settings?.features?.eventBus;
    if (!folder || !/^(on|experimental-on)$/.test(String(f?.state ?? 'experimental-off')) || f?.seatEvents === false) return false;
    const line = JSON.stringify({ v: 1, ts: new Date().toISOString(), kind, by: { proc, pid: process.pid }, run: path.basename(folder), id: `${process.pid}-${Date.now().toString(36)}`, data });
    const fd = fs.openSync(path.join(folder, 'events.jsonl'), 'a', 0o600);
    try { fs.writeSync(fd, `${line}\n`); } finally { fs.closeSync(fd); }
    return true;
  } catch {
    return false;
  }
}

function decide(input, settings, { root = process.cwd(), now = Date.now() } = {}) {
  const r = verdictOf(input, settings, { root, now });
  if (!r.block && DISPATCH_TOOLS.includes(input?.tool_name) && typeof input.tool_input?.subagent_type === 'string') {
    const ti = input.tool_input;
    const prompt = typeof ti.prompt === 'string' ? ti.prompt : '';
    const runs = String(settings?.paths?.runs ?? '.pipeline');
    const openHours = Number(settings?.features?.foregroundGuard?.openHours) > 0 ? Number(settings.features.foregroundGuard.openHours) : DEFAULT_OPEN_HOURS;
    const track = TRACK_FIELD.exec(prompt);
    const brief = RUN_PATH_FIELD.exec(prompt);
    RUN_PATH_FIELD.lastIndex = 0;
    seatEvent(dispatchRun(prompt, root, runs, openHours, now), 'seat.dispatch', { seat: ti.subagent_type, track: track ? track[1].toUpperCase() : null, brief: brief ? brief[1] : null, tool: input.tool_name }, settings, 'foreground-guard');
  }
  return r;
}

function verdictOf(input, settings, { root, now }) {
  if (!input) return { block: false };
  const timer = TIMER_TOOLS.includes(input.tool_name);
  const dispatch = DISPATCH_TOOLS.includes(input.tool_name);
  const background = dispatch && input.tool_input?.run_in_background === true;
  if (!timer && !dispatch) return { block: false };
  if (dispatch) {
    const a = approvalDecision(input, settings, root, now);
    if (a.block) return a;
  }
  const feature = settings?.features?.foregroundGuard;
  const state = feature?.state ?? 'experimental-off';
  if (!/^(on|experimental-on)$/.test(state)) return { block: false };
  // a foreground dispatch: pin the flag so that the host's background default never applies (AM-26, D205)
  if (dispatch && !background && input.tool_input?.run_in_background !== false) return { block: false, update: { ...(input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {}), run_in_background: false } };
  if (dispatch && !background) return { block: false }; // the flag is written false: nothing to pin, nothing to block
  const runs = String(settings?.paths?.runs ?? '.pipeline');
  const rule = timer
    ? '  Every seat runs in the foreground (REQ-2004, REQ-2022): dispatch it and wait for its return in the same step. No timer, wake-up or sleep waits for a seat.'
    : '  Every seat runs in the foreground (REQ-2004, REQ-2033): dispatch it without run_in_background and read its return in the same step. A run never ends its turn while a seat is running.';
  const what = timer ? `${input.tool_name}` : `${input.tool_name} with run_in_background`;
  const scope = SCOPES.includes(feature?.scope) ? feature.scope : 'run';
  if (scope === 'project') {
    return { block: true, reason: `Blocked ${what}: features.foregroundGuard.scope is "project" — this checkout runs the pipeline, and a pipeline run waits for no timer and runs no seat in the background.\n${rule}` };
  }
  const open = openRuns(root, runs, Number(feature?.openHours) > 0 ? Number(feature.openHours) : DEFAULT_OPEN_HOURS, now);
  if (!open.length) return { block: false };
  const file = path.relative(root, open[0].path).split(path.sep).join('/');
  return { block: true, reason: `Blocked ${what}: a pipeline run is open (${file}, written in the last openHours).\n${rule}` };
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
  if (result.block) {
    process.stderr.write(`${result.reason}\n`);
    process.exit(2);
  }
  if (result.update) process.stdout.write(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: result.update } })}\n`);
  process.exit(0);
}

module.exports = { decide, seatEvent, openRuns, approval, approvalTracks, approvalDecision, hashOf, TIMER_TOOLS, DISPATCH_TOOLS, DEFAULT_OPEN_HOURS, SCOPES, APPROVAL_RECORD, DEFAULT_APPROVAL_TRACKS, TRACK_FIELD };
