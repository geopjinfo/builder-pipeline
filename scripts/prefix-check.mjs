#!/usr/bin/env node
/**
 * prefix-check — what a session loads before its first word, by group (specs/pipeline-cost-5.spec.md REQ-2040,
 * D164; the two figures: specs/codex-target.spec.md REQ-2077). Rule and reading: scripts/lib/prefix-check.cjs.
 *
 *   npx builder-pipeline run prefix-check [--tool claude-code] [--max-kb N] [--max-always-on-tokens N] [--json]
 * (folder layout: node scripts/prefix-check.mjs …)
 *
 * One line per installed file with its bytes and an estimated token count (bytes / 4, labelled `~`), in four groups:
 * `session` (the pointer block), `skill` (the pipeline skill), `references` (loaded on demand) and `seats` (one agent
 * file per seat). Then `ALWAYS-ON:` (the pointer block, read on every turn), `ON-INVOKE:` (the skill, read when it
 * triggers) and last `PREFIX: <session + skill bytes> bytes (~<tokens> tokens)`. With `--max-kb N` the exit is 1
 * when the prefix is over N kilobytes; with `--max-always-on-tokens N` when the always-on figure is over N tokens.
 * No kit install for the tool: exit 2. A free check: no §16 feature.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { runHint, projectRoot } = require('./lib/run-hint.cjs');
const lib = require('./lib/prefix-check.cjs');

const USAGE = `usage: ${runHint('prefix-check')} [--tool ${Object.keys(lib.TOOLS).join('|')}] [--max-kb N] [--max-always-on-tokens N] [--json]`;
const fail = (msg) => {
  console.error(`prefix-check: ${msg}\n${USAGE}`);
  process.exit(lib.EXIT.error);
};

const argv = process.argv.slice(2);
const opts = { tool: 'claude-code', maxKb: null, maxAlwaysOnTokens: null, json: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const value = () => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) fail(`${a} needs a value`);
    i++;
    return v;
  };
  const positive = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) fail(`${a} needs a positive number`);
    return n;
  };
  if (a === '--tool') opts.tool = value();
  else if (a === '--max-kb') opts.maxKb = positive(value());
  else if (a === '--max-always-on-tokens') opts.maxAlwaysOnTokens = positive(value());
  else if (a === '--json') opts.json = true;
  else fail(`unknown argument ${a}`);
}

const result = lib.measure({ root: projectRoot(), tool: opts.tool });
if (!result.ok) {
  console.error(`prefix-check: ${result.error}`);
  process.exit(lib.EXIT.error);
}
const gates = { maxKb: opts.maxKb, maxAlwaysOnTokens: opts.maxAlwaysOnTokens };
const over = lib.over(result, gates);
if (opts.json) console.log(JSON.stringify({ ...result, maxKb: opts.maxKb, maxAlwaysOnTokens: opts.maxAlwaysOnTokens, over: over !== null, overGate: over }, null, 2));
else {
  for (const line of lib.render(result)) console.log(line);
  if (over === 'prefix') console.log(`OVER: the prefix is over ${opts.maxKb} KB`);
  if (over === 'alwaysOn') console.log(`OVER: the always-on figure is over ${opts.maxAlwaysOnTokens} tokens`);
}
process.exit(lib.exitCode(result, opts.maxKb, opts.maxAlwaysOnTokens));
