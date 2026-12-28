#!/usr/bin/env node
/**
 * `npx builder-pipeline run cost-window --since <iso> --until <iso> [--rates <pricing.cjs>] [--transcripts <dir>] [--json]`
 * `npx builder-pipeline run cost-window --pr <n> [--rates <pricing.cjs>] [--transcripts <dir>] [--json]`
 * (folder layout: node scripts/cost-window.mjs in place of npx builder-pipeline run cost-window)
 *
 * Every token the harness recorded in a time window, by seat, priced at the current rate table — or at
 * another table passed with `--rates`, to compare like with like. It reads the transcripts directly: every
 * subagent dispatch whose first turn falls in the window, and every session's own (orchestrator) turns
 * inside the window. It is the instrument a later change is re-measured with.
 *
 * It counts EVERYTHING in the window, pipeline or not; narrow the window to one run to measure a run.
 * A dispatch whose model has no rate is counted as unpriced and SAID, never added as $0.
 *
 * HARNESS. `features.costAccounting.reader` picks the reader: `claude-code` reads the Claude Code project
 * transcripts (session-usage.cjs); `codex` reads Codex CLI rollout files (codex-usage.cjs) under
 * `--transcripts <dir>`, else `$CODEX_HOME/sessions`, else `~/.codex/sessions` — one session file is one dispatch,
 * its seat the session's `agent_role` or `codex-session`, and a file whose shape the reader does not know is
 * listed as `unmeasurable: <file>: <reason>`. Codex models have no shipped rate, so they are unpriced unless
 * `--rates` names a table. Any other reader value is refused by the profile loader; the "unmeasurable with this
 * harness" line stays as the last guard, exit 0.
 *
 * PULL REQUEST (REQ-2079). `--pr <n>` prints one line: `PR #<n> · <k> runs (<keys>) · $<total>` and `· checks <s> s`
 * when a run's `handback.json` carries `elapsedMs` (REQ-2083). A run belongs to the pull request when an event of its
 * `<paths.runs>/<key>/run.jsonl` carries `pr: <n>` (`run.start`, `run.end` or a `pr` event); its window is `run.start`
 * to `run.end`, else the last event. A run the reader cannot price in full makes the line `unmeasurable: <reason>`
 * with the priced part named, never a total. `--transcripts <dir>` points either reader at a directory.
 *
 * Exit codes: 0 report printed · 2 usage error or invalid profile.
 * The pure helpers below are exported for tests; the CLI runs only when this file is invoked directly.
 */
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { runHint } = require('./lib/run-hint.cjs');

const runCost = require('./lib/run-cost.cjs');

// The pure helpers live in scripts/lib/run-cost.cjs (REQ-2079) so the `--pr` line and `ledger-row` read the same
// figure; they are re-exported here for the tests and for anyone who imported them from this entry.
export const { dispatchInWindow, addSummary, summarise } = runCost;

export function render({ rows, total, unpriced }, { since, until, rates, dir }) {
  const m = (n) => `${(n / 1e6).toFixed(1)}M`;
  const out = [
    `window ${since} → ${until} · rates ${rates ?? '—'}${dir ? ` · transcripts ${dir}` : ''}`,
    '| Seat | Dispatches | Turns | Output | Cache read | Cache write | Cost | Share |',
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    out.push(
      `| ${r.seat} | ${r.dispatches} | ${r.turns} | ${m(r.outputTokens)} | ${m(r.cacheReadTokens)} | ${m(r.cacheWriteTokens)} | $${r.cost.toFixed(2)}${r.unpriced ? ` (+${r.unpriced} unpriced)` : ''} | ${total ? Math.round((100 * r.cost) / total) : 0}% |`,
    );
  }
  // A partial total presented as whole is a lie; say what it leaves out.
  out.push(unpriced ? `TOTAL $${total.toFixed(2)} — PARTIAL: ${unpriced} dispatch(es) unpriced` : `TOTAL $${total.toFixed(2)}`);
  return out.join('\n');
}

const USAGE = `usage: ${runHint('cost-window')} --since <iso> --until <iso> [--rates <pricing.cjs>] [--transcripts <dir>] [--json]\n       ${runHint('cost-window')} --pr <n> [--rates <pricing.cjs>] [--transcripts <dir>] [--json]`;

function main() {
  const argv = process.argv.slice(2);
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i === -1 ? null : argv[i + 1] ?? null;
  };
  const since = arg('--since');
  const until = arg('--until');
  const pr = arg('--pr');
  if (pr !== null && !/^#?\d+$/.test(pr)) {
    console.error(`cost-window: --pr needs a pull request number\n${USAGE}`);
    process.exit(2);
  }
  if (pr === null && (!since || !until)) {
    console.error(USAGE);
    process.exit(2);
  }
  const profile = require('./lib/profile.cjs');
  const { settings, errors } = profile.load(process.cwd());
  if (errors.length > 0) {
    console.error(`cost-window: the profile is invalid —\n  ${errors.join('\n  ')}`);
    process.exit(2);
  }
  const opts = { transcripts: arg('--transcripts'), rates: arg('--rates') };
  if (pr !== null) return prMain(Number(pr.replace('#', '')), settings, opts, argv.includes('--json'));
  const accounting = profile.feature(settings, 'costAccounting');
  if (!accounting.enabled) {
    console.log(accounting.line);
    process.exit(0);
  }
  const w = runCost.windowCost(settings, since, until, opts);
  if (!w.ok) {
    console.log(w.reason);
    process.exit(0);
  }
  const { ok, reader, rates, dir, notes, ...result } = w;
  if (argv.includes('--json')) {
    console.log(JSON.stringify({ since, until, ...(reader === 'codex' ? { reader, transcripts: dir } : {}), rates, ...result }, null, 2));
    return;
  }
  for (const n of notes) console.log(n);
  console.log(render(result, { since, until, rates, dir }));
}

/** REQ-2079: one line per pull request — its runs (from the run logs), their priced total, the checks' seconds. */
function prMain(n, settings, opts, json) {
  const runsDir = resolve(process.cwd(), settings.paths.runs);
  const c = runCost.prCost(settings, runsDir, n, opts);
  if (json) console.log(JSON.stringify(c, null, 2));
  else console.log(runCost.prLine(c));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
