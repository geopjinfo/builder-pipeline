'use strict';
/**
 * The cost of a window and of a pull request (specs/reset-resume-cost-pr.spec.md REQ-2079, REQ-2083; D226).
 *
 * `cost-window` reads every token the harness recorded in a time window, by seat. This module holds that reading as
 * plain functions, so the same figure reaches the `--pr <n>` line, the `Cost` column of `ledger-row board` and any
 * later caller. The run log is the join: a run belongs to a pull request when an event of its `run.jsonl` carries
 * `pr: <n>` (`run.start`, `run.end`, or a `pr` event); its window is `run.start` to `run.end` (else the last event).
 *
 * The rule of cost-window stands: a dispatch whose model has no rate is unpriced and said, never added as $0; a
 * run with an unpriced dispatch makes the pull request's total `unmeasurable` with the priced part named. A run's
 * `handback.json` may carry `elapsedMs.total` (REQ-2083): the seconds the hand-back checks took, summed per run.
 */
const { existsSync, readFileSync, readdirSync, statSync } = require('node:fs');
const { join, resolve } = require('node:path');
const runLog = require('./run-log.cjs');

const TOKEN_KEYS = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens'];

/** A subagent dispatch is in the window when its first turn is. */
const dispatchInWindow = (summary, since, until) =>
  Boolean(summary) && summary.turns > 0 && Boolean(summary.firstTs) && summary.firstTs >= since && summary.firstTs <= until;

/** Add one summary (the session-usage `sumTurns` shape) to its seat's row; `cost` null = a model with no rate. */
function addSummary(seats, seat, summary, cost) {
  const name = seat ?? 'unknown';
  const row = seats.get(name) ?? { seat: name, dispatches: 0, turns: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, cost: 0, unpriced: 0 };
  row.dispatches += 1;
  row.turns += summary.turns ?? 0;
  for (const k of TOKEN_KEYS) row[k] += summary[k] ?? 0;
  if (cost === null || cost === undefined) row.unpriced += 1;
  else row.cost += cost;
  seats.set(name, row);
  return seats;
}

/** Rows by cost, the total, and whether that total is partial (some dispatch unpriced). */
function summarise(seats) {
  const rows = [...seats.values()].sort((a, b) => b.cost - a.cost);
  const total = rows.reduce((a, r) => a + r.cost, 0);
  const unpriced = rows.reduce((a, r) => a + r.unpriced, 0);
  return { rows, total, unpriced, partial: unpriced > 0 };
}

/** The rate table: the kit's own, or the file `--rates` names. */
const ratesOf = (rates) => require(rates ? resolve(rates) : './pricing.cjs');

/**
 * Every token recorded in [since, until] through the configured reader.
 * @returns {{ ok: true, reader: string, rates: string, dir: string, rows, total, unpriced, partial, notes: string[] }
 *   | { ok: false, reason: string }}
 */
function windowCost(settings, since, until, { transcripts = null, rates = null, cwd = process.cwd() } = {}) {
  const profile = require('./profile.cjs');
  const accounting = profile.feature(settings, 'costAccounting');
  if (!accounting.enabled) return { ok: false, reason: accounting.line };
  const reader = accounting.config.reader;
  const pricing = ratesOf(rates);
  const su = require('./session-usage.cjs');
  if (reader === 'codex') {
    const codex = require('./codex-usage.cjs');
    const dir = codex.sessionsDir(transcripts);
    const { sessions, unmeasurable, coverage } = codex.collect(dir, { since, until });
    const seats = new Map();
    for (const s of sessions) if (s.summary.turns > 0) addSummary(seats, s.seat, s.summary, su.costOf(s.summary, pricing));
    const notes = unmeasurable.map((u) => `unmeasurable: ${u.file}: ${u.reason}`);
    if (coverage.truncated) notes.push(`coverage: scanned ${coverage.scanned} of ${coverage.total} session files (cap ${coverage.limit}) — the window may be under-counted`);
    return { ok: true, reader, rates: pricing.version, dir, ...summarise(seats), notes, unmeasurable, coverage };
  }
  if (reader !== 'claude-code') return { ok: false, reason: 'cost window: unmeasurable with this harness' };
  const { transcriptDir } = require('./transcript-usage.cjs');
  const dir = transcripts ? resolve(transcripts) : transcriptDir(cwd);
  const index = su.subagentIndex(dir);
  const seats = new Map();
  for (const [agentId] of index) {
    const s = su.subagentUsage(agentId, index);
    if (!dispatchInWindow(s, since, until)) continue;
    addSummary(seats, s.agentType, s, su.costOf(s, pricing));
  }
  for (const name of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.jsonl')) : []) {
    const s = su.sumTurns(su.records(join(dir, name)), { sidechain: false, since, until });
    if (s.turns > 0) addSummary(seats, 'orchestrator', s, su.costOf(s, pricing));
  }
  return { ok: true, reader, rates: pricing.version, dir, ...summarise(seats), notes: [] };
}

/** The pull request number an event names: `pr: 12`, `pr: "#12"`, `pr: "PR 12"`, `number: 12` on a `pr` event. */
function prOf(event) {
  if (!event || typeof event !== 'object') return null;
  const kind = event.kind ?? event.type ?? event.t ?? event.event;
  const raw = event.pr ?? event.pullRequest ?? event.pull_request ?? (kind === 'pr' ? event.number : undefined);
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') return Number.isInteger(raw) && raw > 0 ? raw : null;
  const m = /^\s*(?:PR\s*)?#?\s*(\d+)\s*$/i.exec(String(raw));
  return m ? Number(m[1]) : null;
}

/** Whole milliseconds of `elapsedMs.total` in a run folder's handback.json, or null. */
function checksMsOf(folder) {
  try {
    const j = JSON.parse(readFileSync(join(folder, 'handback.json'), 'utf8'));
    const n = j && j.elapsedMs && j.elapsedMs.total;
    return Number.isFinite(n) ? Math.round(n) : null;
  } catch {
    return null;
  }
}

/**
 * Every run under `<runsDir>` with a run log: { key, since, until, pr, branch, checksMs }. `since` is `run.start`'s
 * time; `until` is `run.end`'s, else the last event's; a run without a time has both null.
 */
function runsOf(runsDir) {
  if (!existsSync(runsDir)) return [];
  const out = [];
  for (const key of readdirSync(runsDir).sort()) {
    const folder = join(runsDir, key);
    let isDir = false;
    try { isDir = statSync(folder).isDirectory(); } catch { /* a file beside the runs */ }
    if (!isDir) continue;
    const file = join(folder, 'run.jsonl');
    if (!existsSync(file)) continue;
    const log = runLog.read(file);
    let pr = null;
    for (const e of log.events) {
      const n = prOf(e);
      if (n !== null) pr = n; // the last word wins: run.end after run.start
    }
    const since = log.run && log.run.ts ? log.run.ts : null;
    const until = log.end && log.end.ts ? log.end.ts : log.lastEventAt;
    out.push({ key, since, until: since ? until : null, pr, branch: (log.run && log.run.branch) || null, checksMs: checksMsOf(folder) });
  }
  return out;
}

/** The runs of one pull request, in key order. */
const runsForPr = (runsDir, n) => runsOf(runsDir).filter((r) => r.pr === n);

/**
 * The cost of one pull request: every run's window priced through the reader.
 * @returns {{ pr: number, runs: object[], total: number|null, checksMs: number|null, unmeasurable: string|null }}
 */
function prCost(settings, runsDir, n, opts = {}) {
  const runs = runsForPr(runsDir, n);
  const priced = [];
  const faults = [];
  let total = 0;
  let checksMs = null;
  if (!runs.length) return { pr: n, runs: [], total: null, checksMs: null, unmeasurable: `no run log carries pr ${n}` };
  for (const r of runs) {
    if (r.checksMs !== null) checksMs = (checksMs || 0) + r.checksMs;
    if (!r.since) {
      faults.push(`${r.key} has no run.start time`);
      priced.push({ ...r, cost: null });
      continue;
    }
    const w = windowCost(settings, r.since, r.until, opts);
    if (!w.ok) return { pr: n, runs: runs.map((x) => ({ ...x, cost: null })), total: null, checksMs, unmeasurable: w.reason };
    if (w.partial) faults.push(`${r.key} has ${w.unpriced} unpriced dispatch${w.unpriced === 1 ? '' : 'es'}`);
    total += w.total;
    priced.push({ ...r, cost: w.total, partial: w.partial, unpriced: w.unpriced, dispatches: w.rows.reduce((a, x) => a + x.dispatches, 0) });
  }
  if (faults.length) return { pr: n, runs: priced, total: null, checksMs, unmeasurable: `${faults.join('; ')}${total ? ` (priced part $${total.toFixed(2)})` : ''}` };
  return { pr: n, runs: priced, total, checksMs, unmeasurable: null };
}

const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;

/** The one line: `PR #12 · 2 runs (k1, k2) · $3.40 · checks 6.0 s`, or `… · unmeasurable: <reason>`. */
function prLine(c) {
  const n = c.runs.length;
  const runs = `${n} run${n === 1 ? '' : 's'}${n ? ` (${c.runs.map((r) => r.key).join(', ')})` : ''}`;
  const figure = c.unmeasurable ? `unmeasurable: ${c.unmeasurable}` : `$${c.total.toFixed(2)}`;
  return `PR #${c.pr} · ${runs} · ${figure}${c.checksMs !== null ? ` · checks ${seconds(c.checksMs)}` : ''}`;
}

/** The `Cost` cell of a board row: the run `<key>`'s priced total, or `unmeasurable (<reason>)`. */
function runCostCell(settings, runsDir, key, opts = {}) {
  const run = runsOf(runsDir).find((r) => r.key === key);
  if (!run) return `unmeasurable (no run log for ${key})`;
  if (!run.since) return `unmeasurable (${key} has no run.start time)`;
  const w = windowCost(settings, run.since, run.until, opts);
  if (!w.ok) return `unmeasurable (${w.reason})`;
  if (w.partial) return `unmeasurable (${w.unpriced} unpriced dispatch${w.unpriced === 1 ? '' : 'es'}; priced part $${w.total.toFixed(2)})`;
  return `$${w.total.toFixed(2)}`;
}

module.exports = { TOKEN_KEYS, dispatchInWindow, addSummary, summarise, windowCost, prOf, checksMsOf, runsOf, runsForPr, prCost, prLine, runCostCell, seconds };
