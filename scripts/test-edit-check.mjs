#!/usr/bin/env node
/**
 * test-edit-check — did the diff change an existing test file the brief does not name? (specs/pipeline-smart-2.spec.md
 * REQ-2057, D186). Rule and reading: scripts/lib/test-edit-check.cjs.
 *
 *   npx builder-pipeline run test-edit-check --since <base> [--brief <file> | --text "<brief>"] [--json]
 * (folder layout: node scripts/test-edit-check.mjs …)
 *
 * Lists the test-folder files changed since the base commit: a deleted one is `DELETED-TEST:`, a renamed one
 * `RENAMED-TEST:`, a modified one the brief does not name is `UNNAMED-TEST:` when a line was removed or changed
 * (`ADAPTED-TEST:`, recorded, when the brief allows existing tests to be updated and no test case was removed;
 * REQ-2070), `EXTENDED:` when lines were only added (or only an import was rewrapped) and `HELPER-EDITED:` when the
 * file holds no test case at the base; a modified one the brief names is `NAMED-TEST:` (refused when a test case was removed); added
 * files are new tests. Exit 1 on a refused line, 0 otherwise, 2 on a bad argument. Without a brief, every modified
 * test file is unnamed. A free check: no profile feature, no off state.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { runHint, projectRoot } = require('./lib/run-hint.cjs');
const lib = require('./lib/test-edit-check.cjs');
const bite = require('./lib/bite-check.cjs');

const USAGE = `usage: ${runHint('test-edit-check')} --since <base> [--brief <file> | --text "<brief>"] [--json]`;
const fail = (msg) => {
  console.error(`test-edit-check: ${msg} — ${USAGE}`);
  process.exit(2);
};

const argv = process.argv.slice(2);
const opts = { since: null, brief: null, text: '', json: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const value = () => {
    const v = argv[i + 1];
    if (v === undefined || (v.startsWith('-') && a !== '--text')) fail(`${a} needs a value`);
    i++;
    return v;
  };
  if (a === '--help' || a === '-h') {
    console.log(USAGE);
    process.exit(0);
  } else if (a === '--since') opts.since = value();
  else if (a === '--brief') opts.brief = value();
  else if (a === '--text') opts.text = value();
  else if (a === '--json') opts.json = true;
  else fail(`unknown flag "${a}"`);
}
if (!opts.since) fail('--since <base> is required');
let brief = opts.text;
if (opts.brief !== null) {
  try {
    brief = readFileSync(resolve(projectRoot(), opts.brief), 'utf8');
  } catch {
    fail(`cannot read ${opts.brief}`);
  }
}
const root = bite.repoRoot(projectRoot()) || bite.repoRoot(process.cwd());
if (!root) fail('not inside a git repository');
const result = lib.check({ root, since: opts.since, brief });
if (!result.ok) {
  console.error(`test-edit-check: ${result.error}`);
  process.exit(2);
}
if (opts.json) console.log(JSON.stringify(result, null, 2));
else for (const line of lib.render(result)) console.log(line);
process.exit(lib.exitCode(result));
