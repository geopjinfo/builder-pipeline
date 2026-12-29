#!/usr/bin/env node
/**
 * SubagentStop hook (matcher `module-builder`) — a builder hand-back carries its evidence, or the seat continues.
 * CLAUDE CODE ONLY.
 *
 * WHY. The builder's finish contract (specs/pipeline-cost-4.spec.md REQ-2036) asks for a test result line, the
 * `bite-check` line and a `files changed: n (unplanned: m)` line. On the third bed the tester seat ran once in fifty
 * runs and the builder's patches were 4.9 times the reference with 3.3 weak assertions per run: the contract is in
 * the persona text, and the text was not enough. A `SubagentStop` hook reads the seat's last message as it hands back
 * and holds the hand-back until the three lines are there. The seat sees the reason and completes its report in the
 * same dispatch; the orchestrator never reads a hand-back without the three lines.
 *
 * THE RULE. With `features.handbackGate` on, a stopping seat whose `agent_type` is in `features.handbackGate.seats`
 * (default `module-builder`) must have, in `last_assistant_message`:
 *   - a test result line: a line that names a tier, a test command or `tests:` with a pass or fail reading;
 *   - a bite-check line: `BITE:` or `WEAK:`;
 *   - a files-changed line: `files changed: n`.
 * A missing line is `{ "decision": "block", "reason": "…" }` on stdout naming REQ-2036 and the missing lines. With
 * `features.handbackGate.refuseWeak` true (the default; specs/pipeline-smart-2.spec.md REQ-2059, D187) a `WEAK:` line
 * that names a test file is a block too: the seat makes the test fail at the base before it hands back, instead of the
 * orchestrator reading the line and re-dispatching (fourth-01: 1.74 weak assertions per run with the line reported,
 * not refused). `BITE: n test file(s) fail at <base>` with no `WEAK:` count passes. Any other seat, the key off, no
 * trusted profile, or `stop_hook_active` true (the seat already continued once for this hook) passes. A failure in
 * the hook passes. Copied, never armed: a person adds the `SubagentStop` entry (adapters/claude-code.md § Settings).
 *
 * THE SEAT EVENT (specs/event-channel.spec.md REQ-2092, D238; `features.eventBus` on, `seatEvents` not false). Every
 * stop of a seat with an `agent_type` is recorded as one `seat.return` line in the newest open run's events.jsonl
 * under `paths.runs`: the seat, the verdict (`pass` or `block`), the number of missing lines and `elapsedMs` since the
 * last `seat.dispatch` of that seat in the same file. The hook writes it; the verdict does not depend on it.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_SEATS = ['module-builder'];

/** A line that reads as a test result: a tier, a test command or `tests:` beside a pass, fail or count reading. */
const TEST_LINE = /^[^\n]*\b(tests?|typecheck|tier|unit|integration|e2e|suite|smoke|lint)\b[^\n]*\b(pass(ed|ing)?|fail(ed|ing|ure)?|green|red|ok|\d+\s*\/\s*\d+)\b[^\n]*$/im;
const TESTS_LABEL = /^\s*tests?:\s*\S/im;
/** The bite-check line: `BITE: n test file(s) fail at <base>`, a `WEAK:` line, or `bite-check: no test files changed since <base>`. */
const BITE_LINE = /\b(BITE|WEAK):|\bbite-check: no test files changed\b/;
/**
 * A WEAK reading as bite-check prints it: `WEAK: <file> passes at <base>` or `WEAK: <file> › <case> passes at <base>`
 * (REQ-2064) at the start of a line, or `; WEAK: <n>` with
 * n above zero at the end of the `BITE:` line. Prose such as "WEAK: 0" or "the WEAK: lines are fixed" does not match.
 */
const WEAK_LINE = /(?:^|\bbite-check:)\s*WEAK:\s*\S+(?:\s+›\s+.+?)?\s+passes at\b|;\s*WEAK:\s*[1-9]\d*\s*$/im;
const FILES_LINE = /\bfiles changed:\s*\d+/i;

/** The checks, in the order the reason names them: [name, test]. */
const REQUIRED = [
  ['a test result line: run the project\'s tiers and quote the result line (or `tests: …`)', (m) => TEST_LINE.test(m) || TESTS_LABEL.test(m)],
  ['the bite-check line: run bite-check (`--since <base>`) and quote its last `BITE:` or `WEAK:` line, or its line that says no test file changed', (m) => BITE_LINE.test(m)],
  ['the files-changed line: `files changed: n (unplanned: m)` with the paths', (m) => FILES_LINE.test(m)],
];

/**
 * @param {object} input     the hook input (`agent_type`, `last_assistant_message`, `stop_hook_active`, …)
 * @param {object} settings  merged pipeline settings (`features.handbackGate`)
 * @returns {{ block: false } | { block: true, reason: string }}
 */
function decide(input, settings, { root = process.cwd(), now = Date.now() } = {}) {
  const r = verdictOf(input, settings);
  if (input && typeof input.agent_type === 'string' && input.agent_type) {
    const folder = newestRun(root, String(settings?.paths?.runs ?? '.pipeline'), now);
    const since = folder ? lastDispatch(folder, input.agent_type) : null;
    seatEvent(folder, 'seat.return', { seat: input.agent_type, verdict: r.block ? 'block' : 'pass', missing: r.missing || 0, elapsedMs: since ? now - since : null }, settings, 'handback-gate');
  }
  return r.block ? { block: true, reason: r.reason } : { block: false };
}

/** The run folder under `runs` whose newest file was written in the last 12 hours, or null (the foreground guard's reading). */
function newestRun(root, runs, now) {
  let best = null;
  try {
    for (const e of fs.readdirSync(path.resolve(root, runs), { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const folder = path.join(path.resolve(root, runs), e.name);
      for (const f of fs.readdirSync(folder, { withFileTypes: true })) {
        if (!f.isFile()) continue;
        let st;
        try { st = fs.statSync(path.join(folder, f.name)); } catch { continue; }
        if (now - st.mtimeMs <= 12 * 3600 * 1000 && (!best || st.mtimeMs > best.mtimeMs)) best = { folder, mtimeMs: st.mtimeMs };
      }
    }
  } catch { return null; }
  return best ? best.folder : null;
}

/** The time of the last `seat.dispatch` of `seat` in the folder's events.jsonl, as ms, or null. */
function lastDispatch(folder, seat) {
  try {
    const lines = fs.readFileSync(path.join(folder, 'events.jsonl'), 'utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"seat.dispatch"')) continue;
      try {
        const e = JSON.parse(lines[i]);
        if (e.kind === 'seat.dispatch' && e.data && e.data.seat === seat) return Date.parse(e.ts) || null;
      } catch { /* a cut line is not the dispatch */ }
    }
  } catch { return null; }
  return null;
}

/** One line in the run's own events.jsonl (REQ-2092): the bus envelope, one open-append-close, mode 0600; never throws. */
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

function verdictOf(input, settings) {
  if (!input || typeof input !== 'object') return { block: false };
  if (input.stop_hook_active === true) return { block: false };
  const feature = settings?.features?.handbackGate;
  const state = feature?.state ?? 'experimental-off';
  if (!/^(on|experimental-on)$/.test(state)) return { block: false };
  const seats = Array.isArray(feature?.seats) && feature.seats.length ? feature.seats.map(String) : DEFAULT_SEATS;
  if (!seats.includes(String(input.agent_type ?? ''))) return { block: false };
  const message = typeof input.last_assistant_message === 'string' ? input.last_assistant_message : '';
  const missing = REQUIRED.filter(([, test]) => !test(message)).map(([name]) => name);
  if (missing.length) {
    return {
      block: true,
      missing: missing.length,
      reason: `The hand-back is missing ${missing.length} of the three lines the builder's finish contract (REQ-2036) returns — ${missing.join('; ')}. Complete the report, then stop.`,
    };
  }
  // the loader hands over JSON values; a person may write "false" or 0 by hand, and each of those means off
  const refuseWeak = !(feature?.refuseWeak === false || feature?.refuseWeak === 'false' || feature?.refuseWeak === 0);
  if (refuseWeak && WEAK_LINE.test(message)) {
    return {
      block: true,
      reason: 'The hand-back carries a WEAK: line: an added or changed test passes at the base commit, so it asserts nothing about the change (REQ-2035, REQ-2059). Make each WEAK test fail at the base (assert the new behaviour, not the old), run bite-check again, quote its BITE: line with no WEAK count, then stop.',
    };
  }
  return { block: false };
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

module.exports = { decide, seatEvent, newestRun, lastDispatch, DEFAULT_SEATS, REQUIRED, TEST_LINE, BITE_LINE, WEAK_LINE, FILES_LINE };
