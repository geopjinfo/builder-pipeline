#!/usr/bin/env node
/**
 * handback-check — the hand-back in one command (specs/pipeline-smart-4.spec.md REQ-2067, REQ-2068, D206). Rule and
 * reading: scripts/lib/handback-check.cjs.
 *
 *   npx builder-pipeline run handback-check --since <base> --brief <file> [--run <key>] [--track <TRACK>]
 *       [--command "<test command> {files}"] [--medium [6]] [--solo [2]] [--shared a,b] [--json]
 * (folder layout: node scripts/handback-check.mjs …)
 *
 * Runs bite-check, test-edit-check and track-check in this process, each printing its own block; a `WEAK:` file that
 * existed at the base is `ADAPTED:` and does not refuse; a backtick literal of a finding block absent from the diff is
 * `LITERAL-MISSING:` (a refusal when the brief carries a finding list). With `--run <key>` it writes
 * `<paths.runs>/<key>/handback.json` and `walk.md` (the brief's expected-behaviour sentences as a numbered list, plus
 * the control item on FIX and ADDITIVE) and prints `WALK: n items`. The last line is `HANDBACK: clean` or
 * `HANDBACK: refused (<reasons>)`. Without --command the test command is §16 `commands.affected`, else derived from
 * `commands.tier` or the package.json `test` script as bite-check does; with none, exit 3 and never clean.
 * Exit 0 clean, 1 refused, 2 a bad argument, an unknown base or no repository, 3 not configured. A free check.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { runHint } = require('./lib/run-hint.cjs');
const profile = require('./lib/profile.cjs');
const bite = require('./lib/bite-check.cjs');
const lib = require('./lib/handback-check.cjs');

const USAGE = `usage: ${runHint('handback-check')} --since <base> --brief <file> [--run <key>] [--track <TRACK>] [--command "<test command> {files}"] [--medium [6]] [--solo [2]] [--shared <file,file>] [--json]`;
const fail = (msg) => {
  console.error(`handback-check: ${msg}\n${USAGE}`);
  process.exit(lib.EXIT.error);
};
function testScript(root) {
  try { return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))?.scripts?.test || null; } catch { return null; }
}

const argv = process.argv.slice(2);
const opts = { since: null, brief: null, run: null, track: null, command: null, medium: null, solo: null, shared: [], json: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const value = () => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) fail(`${a} needs a value`);
    i++;
    return v;
  };
  const optional = (dflt) => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('-')) return dflt;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) fail(`${a} needs a whole number of 1 or more`);
    i++;
    return n;
  };
  if (a === '--help' || a === '-h') {
    console.log(USAGE);
    process.exit(0);
  } else if (a === '--since') opts.since = value();
  else if (a === '--brief') opts.brief = value();
  else if (a === '--run') opts.run = value();
  else if (a === '--track') opts.track = value();
  else if (a === '--command') opts.command = value();
  else if (a === '--medium') opts.medium = optional(6);
  else if (a === '--solo') opts.solo = optional(2);
  else if (a === '--shared') opts.shared = value().split(',').map((s) => s.trim()).filter(Boolean);
  else if (a === '--json') opts.json = true;
  else fail(`unknown argument ${a}`);
}
if (!opts.since) fail('--since <base> is required');
if (!opts.brief) fail('--brief <file> is required');

const root = bite.repoRoot(process.cwd());
if (!root) fail('not inside a git repository');
let brief;
try {
  brief = readFileSync(resolve(process.cwd(), opts.brief), 'utf8');
} catch {
  fail(`cannot read ${opts.brief}`);
}

const { settings } = profile.load(root);
if (!opts.command) {
  const affected = settings?.commands?.affected;
  if (typeof affected === 'string' && affected.trim() && !/^<.*>$/.test(affected.trim())) opts.command = affected.trim();
  else {
    const tier = settings?.commands?.tier;
    const candidates = [['commands.tier', typeof tier === 'string' ? tier.replace(/\{tier\}/g, settings?.commands?.tiers?.[0] || 'unit') : null], ['package.json test script', testScript(root)]];
    for (const [source, script] of candidates) {
      const derived = bite.commandFromScript(script);
      if (derived) { opts.command = derived; console.error(`handback-check: test command derived from ${source}: ${derived}`); break; }
    }
  }
}
if (/^<.*>$/.test(String(opts.run || ''))) fail('--run needs the run key, not a placeholder');

const runsDir = String(settings?.paths?.runs ?? '.pipeline');
if (opts.run && !lib.RUN_KEY.test(opts.run)) fail(`--run ${opts.run}: one folder name under ${runsDir}, no separator`);
const result = lib.check({ root, since: opts.since, brief, briefPath: opts.brief, command: opts.command, track: opts.track, medium: opts.medium, solo: opts.solo, shared: opts.shared, runs: runsDir });
if (!result.ok) fail(result.error);
let walk = null;
if (opts.run) walk = lib.writeRun({ root, runs: runsDir, key: opts.run, result, brief });
if (opts.json) console.log(JSON.stringify({ ...result, walk }, null, 2));
else for (const line of lib.render(result, { walk })) console.log(line);
process.exit(result.exit);
