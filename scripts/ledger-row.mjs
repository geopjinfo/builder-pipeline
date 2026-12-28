/**
 * One ledger row, not the ledger. Rules: scripts/lib/table-row.cjs.
 *
 *   npx builder-pipeline run ledger-row registry <ID> [<ID> …]           rows of paths.registry
 *   npx builder-pipeline run ledger-row board <board.md | key> <ROW> …    rows of a task board (<paths.boards>/<key>.md)
 *       [--transcripts <dir>]                                              with a `Cost` column while costAccounting is on (REQ-2079)
 * (folder layout: node scripts/ledger-row.mjs in place of npx builder-pipeline run ledger-row)
 *
 * Prints the section, the table header and the row, with its `file:line`. Settings: paths.registry · paths.boards ·
 * features.rowReader.state (off → "rowReader: not configured", exit 0).
 *
 * Exit 0 every id found · 1 an id is not found — a seat that cannot find its row must say so, not fall back to
 * reading the whole file · 2 usage, a missing file, or an invalid profile.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { runHint } = require('./lib/run-hint.cjs');
const { findRows } = require('./lib/table-row.cjs');
const profile = require('./lib/profile.cjs');

const argv = process.argv.slice(2);
// `--transcripts <dir>` (REQ-2079): where the cost column's reader looks; taken out before the ids are read
const ti = argv.indexOf('--transcripts');
const transcripts = ti === -1 ? null : argv[ti + 1] ?? null;
if (ti !== -1) argv.splice(ti, transcripts === null ? 1 : 2);
const [mode, ...rest] = argv;
if (mode !== 'registry' && mode !== 'board') {
  console.error(`usage: ${runHint('ledger-row')} registry <ID>… | board <board.md | key> <ROW>… [--transcripts <dir>]`);
  process.exit(2);
}

const loaded = profile.load(process.cwd());
if (loaded.errors.length > 0) {
  console.error(`ledger-row: PIPELINE_PROFILE.md is invalid — run ${runHint('features')}`);
  for (const e of loaded.errors) console.error(`  ${e}`);
  process.exit(2);
}
const feature = profile.feature(loaded.settings, 'rowReader');
if (!feature.enabled) {
  console.log(feature.line);
  process.exit(0);
}
const { paths } = loaded.settings;

let file;
let ids;
let costCell = null;
if (mode === 'registry') {
  file = paths.registry;
  ids = rest;
} else {
  const target = rest[0] ?? '';
  file = target.endsWith('.md') ? target : join(paths.boards, `${target}.md`);
  ids = rest.slice(1);
  // REQ-2079: the run's priced total beside the row while costAccounting is on; off, no column
  if (profile.feature(loaded.settings, 'costAccounting').enabled) {
    const key = target.endsWith('.md') ? basename(target, '.md') : target;
    costCell = require('./lib/run-cost.cjs').runCostCell(loaded.settings, resolve(process.cwd(), paths.runs), key, { transcripts });
  }
}
if (!existsSync(file) || ids.length === 0) {
  console.error(`ledger-row: ${!existsSync(file) ? `no such file ${file}` : 'no row id given'}`);
  process.exit(2);
}

const shown = file.replace(/\\/g, '/');
const text = readFileSync(file, 'utf8');
let missing = 0;
for (const id of ids) {
  const hits = findRows(text, id);
  if (hits.length === 0) {
    console.log(`${id}: not found in ${shown}`);
    missing += 1;
    continue;
  }
  for (const h of hits) {
    console.log(`## ${h.section ?? '(no section)'} — ${shown}:${h.line}`);
    console.log(costCell === null ? h.header : `${h.header} Cost |`);
    console.log(costCell === null ? h.row : `${h.row} ${costCell} |`);
    console.log('');
  }
}
process.exit(missing === 0 ? 0 : 1);
