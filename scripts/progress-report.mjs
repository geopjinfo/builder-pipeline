/**
 * `npx builder-pipeline run progress-report` — one offline HTML page for the whole pipeline (REQ-2087).
 * (folder layout: node scripts/progress-report.mjs in place of npx builder-pipeline run progress-report)
 *
 * WHAT IT PRODUCES. `<paths.boards>/progress.html`: the module boards with their progress, the seats and lanes that
 * run now, what the pipeline does next, the state of each run (track, last gate, hand-back, report gate) and the
 * planned flow of the active track as one inline SVG. No stylesheet, script, font or image is loaded from anywhere,
 * so the page opens from `file://` on an offline host. Rules: scripts/lib/progress-report.cjs.
 *
 * WHAT IT IS NOT. Not a ledger. The markdown boards stay the truth and the page says so in its footer. A source that
 * is absent renders as absent, never as zero.
 *
 *   npx builder-pipeline run progress-report                 write <paths.boards>/progress.html
 *   npx builder-pipeline run progress-report --open          …and open it
 *   npx builder-pipeline run progress-report --out <path>    write the page elsewhere
 *   npx builder-pipeline run progress-report --json          print the page's data instead of writing the page
 *   npx builder-pipeline run progress-report --root <dir>    a project root other than the cwd (tests, worktrees)
 *
 * The command runs with or without `features.progressReport`; the key only decides whether `board-watch` re-renders
 * the page on every sweep. Exit 0 · 2 on a usage error.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { relative, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { runHint, projectRoot } = require('./lib/run-hint.cjs');
const profile = require('./lib/profile.cjs');
const progress = require('./lib/progress-report.cjs');

const argv = process.argv.slice(2);
const WITH_VALUE = new Set(['--out', '--root']);
const KNOWN = new Set(['--open', '--json', ...WITH_VALUE]);
const usage = `usage: ${runHint('progress-report')} [--open] [--out <path>] [--json] [--root <dir>]`;

const flag = (name) => {
  const i = argv.indexOf(name);
  if (i === -1) return null;
  const v = argv[i + 1];
  if (!v || v.startsWith('--')) {
    console.error(`progress-report: ${name} needs a value\n${usage}`);
    process.exit(2);
  }
  return v;
};
const unknown = argv.filter((a, i) => a.startsWith('--') && !KNOWN.has(a) && !WITH_VALUE.has(argv[i - 1]));
const positional = argv.filter((a, i) => !a.startsWith('--') && !WITH_VALUE.has(argv[i - 1]));
if (unknown.length || positional.length) {
  console.error(`progress-report: unknown argument ${[...unknown, ...positional].join(' ')}\n${usage}`);
  process.exit(2);
}

const root = resolve(flag('--root') ?? projectRoot());
const settings = profile.load(root).settings;
const out = flag('--out');

if (argv.includes('--json')) {
  const { model } = progress.report({ root, settings });
  process.stdout.write(`${JSON.stringify(model, null, 2)}\n`);
} else {
  const { file, model } = progress.write({ root, settings, out });
  const rel = relative(root, file).split('\\').join('/') || file;
  console.log(
    `progress-report: wrote ${rel} — ${model.totals.modules} module(s), ${model.running.seats.length} seat(s) and ${model.running.lanes.length} lane(s) running, ${model.pending.phases.reduce((a, p) => a + p.next.length, 0)} phase(s) pending`,
  );
  if (argv.includes('--open')) {
    try {
      execFileSync(process.platform === 'win32' ? 'cmd' : 'open', process.platform === 'win32' ? ['/c', 'start', '', file] : [file], { stdio: 'ignore' });
    } catch {
      /* opening is a convenience; a headless host must not fail the render over it */
    }
  }
}
