#!/usr/bin/env node
/**
 * bite-check — does every added or changed test fail at the base commit? (specs/pipeline-cost-4.spec.md REQ-2035,
 * D157). Rule and reading: scripts/lib/bite-check.cjs.
 *
 *   npx builder-pipeline run bite-check --since <base> [--command "<test command> {files}"] [--json]
 * (folder layout: node scripts/bite-check.mjs …)
 *
 * Copies the test files added or changed since <base> into a temporary worktree at <base> and runs the command on
 * each. A file that passes there is `WEAK: <file> passes at <base>` (exit 1); otherwise `BITE: n test file(s) fail at
 * <base>` (exit 0). A file that fails there with cases that pass, read from TAP output, lists each as `WEAK: <file> ›
 * <case> passes at <base>` (exit 1; REQ-2064). No test file changed: one line, exit 0. Without --command the command
 * is §16 `commands.affected`, else a node test command derived from `commands.tier` or the package.json `test` script
 * (its file patterns replaced by `{files}`, named on stderr); with none, `bite-check: not configured` and exit 2. Exit 2 outside a git repository, on an unknown base or a bad
 * argument. A free check: no §16 feature, no off state. The working tree is never touched.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { runHint } = require('./lib/run-hint.cjs');
const profile = require('./lib/profile.cjs');
const lib = require('./lib/bite-check.cjs');

function testScript(root) {
  try { return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))?.scripts?.test || null; } catch { return null; }
}

const USAGE = `usage: ${runHint('bite-check')} --since <base> [--command "<test command> {files}"] [--json]`;
const fail = (msg) => {
  console.error(`bite-check: ${msg}\n${USAGE}`);
  process.exit(lib.EXIT.error);
};

const argv = process.argv.slice(2);
const opts = { since: null, command: null, json: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const value = () => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) fail(`${a} needs a value`);
    i++;
    return v;
  };
  if (a === '--since') opts.since = value();
  else if (a === '--command') opts.command = value();
  else if (a === '--json') opts.json = true;
  else fail(`unknown argument ${a}`);
}
if (!opts.since) fail('--since <base> is required');

const root = lib.repoRoot(process.cwd());
if (!root) fail('not inside a git repository');

if (!opts.command) {
  const { settings } = profile.load(root);
  const affected = settings?.commands?.affected;
  if (typeof affected === 'string' && affected.trim() && !/^<.*>$/.test(affected.trim())) opts.command = affected.trim();
  else {
    // No selective command: a project that runs `node --test` names its files on the command line, so its own test
    // script, with the patterns replaced, runs one file (REQ-2064).
    const tier = settings?.commands?.tier;
    const candidates = [['commands.tier', typeof tier === 'string' ? tier.replace(/\{tier\}/g, settings?.commands?.tiers?.[0] || 'unit') : null], ['package.json test script', testScript(root)]];
    for (const [source, script] of candidates) {
      const derived = lib.commandFromScript(script);
      if (derived) { opts.command = derived; console.error(`bite-check: command derived from ${source}: ${derived}`); break; }
    }
  }
}
if (!opts.command) {
  console.error('bite-check: not configured — pass --command "<test command> {files}" or set commands.affected in PIPELINE_PROFILE.md §16');
  process.exit(lib.EXIT.error);
}

const result = lib.check({ root, since: opts.since, command: opts.command });
if (!result.ok) fail(result.error);
if (opts.json) console.log(JSON.stringify(result, null, 2));
else for (const line of lib.render(result)) console.log(line);
process.exit(lib.exitCode(result));
