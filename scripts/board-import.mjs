#!/usr/bin/env node
/**
 * `npx builder-pipeline run board-import --format <ralph|spec-kit|openspec|bmad> <source> --out <board.md> [--force]`
 * (folder layout: node scripts/board-import.mjs in place of npx builder-pipeline run board-import)
 *
 * Writes another tool's task file as a kit build board, so `check-ledgers`, `board-progress` and the ledger audit
 * run over that tool's work in a project that never adopted the pipeline. Rule and formats: scripts/lib/board-import.cjs
 * (keep what the source states, mark what is inferred `⚠ CONFIRM`, list every unmapped line). Needs no profile.
 * `ralph` and `spec-kit` take a file. `openspec` takes a change folder (`openspec/changes/<name>/`) or its `tasks.md`;
 * `bmad` takes an epic folder (`epic-<slug>/`), its `tickets/` folder or its `tickets.toml` (REQ-2081).
 *
 * Exit 0 written · 2 usage, unknown format, missing or unreadable source, invalid source, or the output exists and
 *      --force was not given — nothing is written on any refusal.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, relative, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { runHint } = require('./lib/run-hint.cjs');
const lib = require('./lib/board-import.cjs');

const NAME = 'board-import';
const usage = `usage: ${runHint(NAME)} --format <${lib.FORMATS.join('|')}> <source> --out <board.md> [--force]`;
const die = (message) => {
  console.error(`${NAME}: ${message}`);
  process.exit(2);
};

const args = process.argv.slice(2);
let format = null;
let out = null;
let force = false;
const positional = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--format' || a === '--out') {
    const value = args[i + 1];
    if (!value || value.startsWith('--')) die(`${a} needs a value — ${usage}`);
    if (a === '--format') format = value;
    else out = value;
    i++;
  } else if (a === '--force') force = true;
  else if (a.startsWith('--')) die(`unknown flag ${a} — ${usage}`);
  else positional.push(a);
}
if (!format || !out || positional.length !== 1) die(usage);
if (!lib.FORMATS.includes(format)) die(`unknown format "${format}" — one of ${lib.FORMATS.join(', ')}`);

const source = resolve(positional[0]);
const target = resolve(out);
const slash = (p) => (relative(process.cwd(), p) || p).split('\\').join('/');
if (!existsSync(source)) die(`source missing — ${slash(source)}`);
if (existsSync(target) && !force) die(`${slash(target)} exists — pass --force to overwrite it (the import is a fresh projection; a board you edited is lost)`);

/**
 * What the reader gets. A file format: the file's text. A folder format: `{ files }`, the folder's files by name —
 * for `bmad` the `tickets/` folder (the epic folder's own file is not a ticket), for `openspec` the change folder;
 * a path to one of those files (`tickets.toml`, `tasks.md`) stands for its folder.
 */
function load() {
  const folderFormat = lib.FOLDER_FORMATS[format];
  try {
    if (!folderFormat) return readFileSync(source, 'utf8');
    let dir = statSync(source).isDirectory() ? source : dirname(source);
    if (format === 'bmad' && existsSync(resolve(dir, 'tickets')) && statSync(resolve(dir, 'tickets')).isDirectory()) dir = resolve(dir, 'tickets');
    const files = {};
    for (const name of readdirSync(dir)) {
      const wanted = folderFormat.some((pattern) => (pattern.startsWith('*') ? name.endsWith(pattern.slice(1)) : name === pattern));
      if (!wanted) continue;
      const full = resolve(dir, name);
      if (!statSync(full).isFile()) continue;
      files[name] = readFileSync(full, 'utf8');
    }
    return { files, dir: slash(dir) };
  } catch (e) {
    return die(`source unreadable — ${slash(source)}: ${e.message}`);
  }
}

const loaded = load();
const result = lib.read(format, loaded);
if (result.errors.length > 0) die(result.errors.join('; '));

const key = basename(target).replace(/\.md$/i, '');
const board = lib.render({ key, format, source: loaded && loaded.dir ? loaded.dir : slash(source), date: new Date().toISOString().slice(0, 10) }, result);
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, board);
console.log(`${NAME}: wrote ${slash(target)} — ${lib.summary(result)}`);
