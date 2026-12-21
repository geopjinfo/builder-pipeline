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
 *   - a bite-check line: `BITE:` or `WEAK:` (a WEAK line passes the gate: the orchestrator reads it and acts);
 *   - a files-changed line: `files changed: n`.
 * A missing line is `{ "decision": "block", "reason": "…" }` on stdout naming REQ-2036 and the missing lines. Any
 * other seat, the key off, no trusted profile, or `stop_hook_active` true (the seat already continued once for this
 * hook) passes. A failure in the hook passes. Copied, never armed: a person adds the `SubagentStop` entry
 * (adapters/claude-code.md § Settings).
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_SEATS = ['module-builder'];

/** A line that reads as a test result: a tier, a test command or `tests:` beside a pass, fail or count reading. */
const TEST_LINE = /^[^\n]*\b(tests?|typecheck|tier|unit|integration|e2e|suite|smoke|lint)\b[^\n]*\b(pass(ed|ing)?|fail(ed|ing|ure)?|green|red|ok|\d+\s*\/\s*\d+)\b[^\n]*$/im;
const TESTS_LABEL = /^\s*tests?:\s*\S/im;
const BITE_LINE = /\b(BITE|WEAK):/;
const FILES_LINE = /\bfiles changed:\s*\d+/i;

/** The checks, in the order the reason names them: [name, test]. */
const REQUIRED = [
  ['a test result line: run the project\'s tiers and quote the result line (or `tests: …`)', (m) => TEST_LINE.test(m) || TESTS_LABEL.test(m)],
  ['the bite-check line: run bite-check (`--since <base>`) and quote its `BITE:` or `WEAK:` line', (m) => BITE_LINE.test(m)],
  ['the files-changed line: `files changed: n (unplanned: m)` with the paths', (m) => FILES_LINE.test(m)],
];

/**
 * @param {object} input     the hook input (`agent_type`, `last_assistant_message`, `stop_hook_active`, …)
 * @param {object} settings  merged pipeline settings (`features.handbackGate`)
 * @returns {{ block: false } | { block: true, reason: string }}
 */
function decide(input, settings) {
  if (!input || typeof input !== 'object') return { block: false };
  if (input.stop_hook_active === true) return { block: false };
  const feature = settings?.features?.handbackGate;
  const state = feature?.state ?? 'experimental-off';
  if (!/^(on|experimental-on)$/.test(state)) return { block: false };
  const seats = Array.isArray(feature?.seats) && feature.seats.length ? feature.seats.map(String) : DEFAULT_SEATS;
  if (!seats.includes(String(input.agent_type ?? ''))) return { block: false };
  const message = typeof input.last_assistant_message === 'string' ? input.last_assistant_message : '';
  const missing = REQUIRED.filter(([, test]) => !test(message)).map(([name]) => name);
  if (!missing.length) return { block: false };
  return {
    block: true,
    reason: `The hand-back is missing ${missing.length} of the three lines the builder's finish contract (REQ-2036) returns — ${missing.join('; ')}. Complete the report, then stop.`,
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
    if (profile) result = decide(input, profile.load(root).settings);
  } catch {
    result = { block: false };
  }
  if (result.block) process.stdout.write(`${JSON.stringify({ decision: 'block', reason: result.reason })}\n`);
  process.exit(0);
}

module.exports = { decide, DEFAULT_SEATS, REQUIRED, TEST_LINE, BITE_LINE, FILES_LINE };
