#!/usr/bin/env node
/**
 * size-task — the size of a task before its diff exists (specs/pipeline-smart.spec.md REQ-2051, D175). Rule and
 * reading: scripts/lib/size-task.cjs.
 *
 *   npx builder-pipeline run size-task --brief <file> | --task <file> | --text "<brief>" [--medium [6]] [--solo [2]] [--max-files 4] [--src a,b] [--protected a,b] [--repo <dir> | --no-repo] [--json]
 * (folder layout: node scripts/size-task.mjs …)
 *
 * Reads the brief and prints `SIZE: <track> — <reason>` and `load: <playbook>`: the track the brief supports before
 * any code exists, and the one playbook the smart router reads for it. A `Track:` or `Size hint:` line that names a
 * track wins; then a new bounded context (FULL); then a new dependency, permission key or protected path (ADDITIVE);
 * then a verified finding list, two or more enumerated findings with their expected behaviour (FIX, REQ-2056); then
 * the named files, the modules the brief names (its paths, and the module directories of the repository it uses by
 * name; `--repo` names the repository, default the project root, `--no-repo` reads the brief alone) and the additions
 * against the SMALL limits (MEDIUM with `--medium`); with nothing named, SMALL, because the size is a floor and
 * `track-check` measures the diff after the builder returns. Exit 0 for SOLO and SMALL, 3 for MEDIUM, 4 for FIX, 1
 * for a track that loads the full playbook, 2 on a bad argument. A free check: no profile feature, no off state. Pass `--medium`
 * only with `features.mediumTrack` on and `--solo` only with `features.soloTrack` on.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { runHint, projectRoot } = require('./lib/run-hint.cjs');
const track = require('./lib/track-check.cjs');
const lib = require('./lib/size-task.cjs');

const USAGE = `usage: ${runHint('size-task')} --brief <file> | --task <file> | --text "<brief>" [--medium [${track.DEFAULT_MEDIUM_FILES}]] [--solo [${track.DEFAULT_SOLO_FILES}]] [--max-files ${track.DEFAULT_MAX_FILES}] [--src <dir,dir>] [--protected <path,path>] [--repo <dir> | --no-repo] [--json]`;
const fail = (msg) => {
  console.error(`size-task: ${msg} — ${USAGE}`);
  process.exit(2);
};

const argv = process.argv.slice(2);
const opts = { brief: null, text: null, medium: null, solo: null, maxFiles: track.DEFAULT_MAX_FILES, src: track.DEFAULT_SRC, protected: [], repo: projectRoot(), json: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const value = () => {
    const v = argv[i + 1];
    if (v === undefined || (v.startsWith('-') && a !== '--text')) fail(`${a} needs a value`);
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
  const list = () => value().split(',').map((s) => s.trim()).filter(Boolean);
  if (a === '--help' || a === '-h') {
    console.log(USAGE);
    process.exit(0);
  } else if (a === '--brief' || a === '--task') opts.brief = value(); // --task: the task file the capture hook wrote (REQ-2066)
  else if (a === '--text') opts.text = value();
  else if (a === '--medium') opts.medium = optional(track.DEFAULT_MEDIUM_FILES);
  else if (a === '--solo') opts.solo = optional(track.DEFAULT_SOLO_FILES);
  else if (a === '--max-files') {
    const n = Number(value());
    if (!Number.isInteger(n) || n < 1) fail('--max-files needs a whole number of 1 or more');
    opts.maxFiles = n;
  } else if (a === '--src') opts.src = list();
  else if (a === '--protected') opts.protected = list();
  else if (a === '--repo') opts.repo = resolve(value());
  else if (a === '--no-repo') opts.repo = null;
  else if (a === '--json') opts.json = true;
  else fail(`unknown flag "${a}"`);
}
if (opts.brief === null && opts.text === null) fail('--brief <file>, --task <file> or --text "<brief>" is required');

let text = opts.text;
if (opts.brief !== null) {
  try {
    text = readFileSync(resolve(projectRoot(), opts.brief), 'utf8');
  } catch {
    fail(`cannot read ${opts.brief}`);
  }
}
const result = lib.size(text, { maxFiles: opts.maxFiles, medium: opts.medium, solo: opts.solo, src: opts.src, protected: opts.protected, repo: opts.repo });
if (opts.json) console.log(JSON.stringify(result, null, 2));
else for (const line of lib.render(result)) console.log(line);
process.exit(result.exit);
