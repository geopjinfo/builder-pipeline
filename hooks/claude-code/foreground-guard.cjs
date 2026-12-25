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

/**
 * @param {object} input     the hook input (`tool_name`, `tool_input`, `cwd`, …)
 * @param {object} settings  merged pipeline settings (`features.foregroundGuard`, `paths.runs`)
 * @param {{ root?: string, now?: number }} [options]
 * @returns {{ block: false, update?: object } | { block: true, reason: string }}  `update` is the dispatch input with
 *   `run_in_background: false` set (AM-26), returned for every allowed dispatch that left the flag out while the key is on
 */
function decide(input, settings, { root = process.cwd(), now = Date.now() } = {}) {
  if (!input) return { block: false };
  const timer = TIMER_TOOLS.includes(input.tool_name);
  const dispatch = DISPATCH_TOOLS.includes(input.tool_name);
  const background = dispatch && input.tool_input?.run_in_background === true;
  if (!timer && !dispatch) return { block: false };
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

module.exports = { decide, openRuns, TIMER_TOOLS, DISPATCH_TOOLS, DEFAULT_OPEN_HOURS, SCOPES };
