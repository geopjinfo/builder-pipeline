#!/usr/bin/env node
/**
 * plan-approve — a person's approval of a run's plan, as a file record (specs/plan-approval-scan.spec.md REQ-2076,
 * D217). Rule and reading: scripts/lib/plan-approve.cjs.
 *
 *   npx builder-pipeline run plan-approve <key> --by <name> [--plan <file>] [--json]
 *   npx builder-pipeline run plan-approve <key> --check [--json]
 * (folder layout: node scripts/plan-approve.mjs …)
 *
 * The first form writes `<paths.runs>/<key>/plan-approval.json`: the approver, the file (the run's plan.md, else its
 * brief.md, else --plan), the sha256 of its text and the time. The second reads it: `PLAN-APPROVAL: approved by …`
 * (exit 0), `missing` or `stale` (exit 1). With `features.planApproval` off, --check prints `planApproval: not
 * configured` and exits 3; the record can still be written. A bad argument or no run folder exits 2. With the key on,
 * the foreground guard refuses a builder dispatch on FULL and ADDITIVE until the record is there.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { runHint, projectRoot } = require('./lib/run-hint.cjs');
const profile = require('./lib/profile.cjs');
const lib = require('./lib/plan-approve.cjs');

const USAGE = `usage: ${runHint('plan-approve')} <key> --by <name> [--plan <file>] [--json] | <key> --check [--json]`;
const fail = (msg) => {
  console.error(`plan-approve: ${msg}\n${USAGE}`);
  process.exit(lib.EXIT.error);
};

const argv = process.argv.slice(2);
const opts = { key: null, by: null, plan: null, check: false, json: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const value = () => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) fail(`${a} needs a value`);
    i++;
    return v;
  };
  if (a === '--help' || a === '-h') {
    console.log(USAGE);
    process.exit(0);
  } else if (a === '--by') opts.by = value();
  else if (a === '--plan') opts.plan = value();
  else if (a === '--check') opts.check = true;
  else if (a === '--json') opts.json = true;
  else if (a.startsWith('--')) fail(`unknown option ${a}`);
  else if (opts.key === null) opts.key = a;
  else fail(`one run key only (got ${opts.key} and ${a})`);
}
if (!opts.key) fail('a run key is required');
if (!opts.check && !opts.by) fail('--by <name> is required to approve (or --check to read the record)');

const root = projectRoot();
const settings = profile.load(root).settings;
const runs = String(settings?.paths?.runs ?? '.pipeline');
const folder = lib.runFolder(root, runs, opts.key);
if (!folder) fail(`${opts.key}: a run key is one folder name under ${runs}/`);
const feature = settings?.features?.planApproval || {};
const on = /^(on|experimental-on)$/.test(String(feature.state || 'off'));

if (opts.check) {
  if (!on) {
    console.log(opts.json ? JSON.stringify({ configured: false, status: null }) : 'planApproval: not configured');
    process.exit(lib.EXIT.notConfigured);
  }
  const r = lib.reading(folder);
  if (r.status === 'no-run') fail(`${opts.key}: no run folder at ${runs}/${opts.key}`);
  console.log(opts.json ? JSON.stringify({ configured: true, ...r, line: lib.line(r) }) : lib.line(r));
  process.exit(r.status === 'approved' ? lib.EXIT.approved : lib.EXIT.blocked);
}

const w = lib.approve(folder, { by: opts.by, plan: opts.plan });
if (!w.ok) fail(w.reason);
if (opts.json) console.log(JSON.stringify({ written: w.path, record: w.record, configured: on }));
else {
  console.log(`PLAN-APPROVAL: approved by ${w.record.approver} (${w.record.file}, ${w.record.approvedAt}) → ${runs}/${opts.key}/${lib.RECORD}`);
  if (!on) console.log('planApproval: off in §16 — the record is written; the guard and the gate read it once the key is on');
}
