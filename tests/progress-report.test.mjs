/**
 * REQ-2087 — the pipeline progress report: scripts/progress-report.mjs over scripts/lib/progress-report.cjs, and the
 * board-watch re-render. Every test runs on a COPY of the fixture project (tests/fixtures/progress/project, five
 * modules) or on a project the test builds, in a temporary directory, with BUILDER_ORCH_DIR unset so no orchestrator
 * root outside the copy is read.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const lib = require('../scripts/lib/progress-report.cjs');
const profile = require('../scripts/lib/profile.cjs');

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, '..', 'scripts', 'progress-report.mjs');
const WATCH = join(here, '..', 'scripts', 'board-watch.mjs');
const FIXTURE = join(here, 'fixtures', 'progress', 'project');
/** A clock inside the fixture's run: the running seats started 10:02 and 10:10 UTC on 2026-02-01. */
const NOW = Date.parse('2026-02-01T10:40:00.000Z');

const env = { ...process.env };
delete env.BUILDER_ORCH_DIR;
delete env.BUILDER_PROJECT_ROOT;
const run = (args, cwd) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8', env });

/** A fresh copy of the fixture project (five modules); removed after the test. */
function five(t) {
  const dir = mkdtempSync(join(tmpdir(), 'progress-report-'));
  cpSync(FIXTURE, dir, { recursive: true });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A project with `n` module boards and no run record; `withLog` opens a run log for the first `withLog` boards. */
function project(t, n, { withLog = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'progress-report-n-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'tasks'), { recursive: true });
  for (let i = 1; i <= n; i++) {
    const key = `mod-${String(i).padStart(2, '0')}`;
    const rows = Array.from({ length: 6 }, (_, k) => `| T${k + 1} | Row ${k + 1} of ${key} | ${k < i % 7 ? 'DONE' : k === i % 7 ? 'IN-PROGRESS' : 'PLANNED'} | — |`).join('\n');
    writeFileSync(
      join(dir, 'tasks', `${key}.md`),
      `# Module ${i} — build board\n\n_Started: 2026-02-01 · Track: **FULL** · Branch: \`feat/${key}\`_\n\n## P2 — Code\n\n| # | Task | Status | Evidence |\n|---|---|---|---|\n${rows}\n`,
      'utf8',
    );
    if (i <= withLog) {
      mkdirSync(join(dir, '.pipeline', key), { recursive: true });
      writeFileSync(
        join(dir, '.pipeline', key, 'run.jsonl'),
        [
          JSON.stringify({ kind: 'run.start', ts: '2026-02-01T09:00:00.000Z', module: key, track: 'FULL' }),
          JSON.stringify({ kind: 'step', ts: '2026-02-01T09:05:00.000Z', id: 'P1', phase: 'P1', seat: 'module-planner', status: 'DONE' }),
          JSON.stringify({ kind: 'step', ts: '2026-02-01T09:20:00.000Z', id: 'P2', phase: 'P2', seat: 'module-builder', model: 'model-mid', status: 'RUNNING' }),
          JSON.stringify({ kind: 'gate', ts: '2026-02-01T09:30:00.000Z', gate: 'unit', result: 'GREEN', figure: '12/12' }),
        ].join('\n') + '\n',
        'utf8',
      );
    }
  }
  return dir;
}

const modelOf = (root, now = NOW) => lib.model(lib.gather({ root, settings: profile.load(root).settings, now, env }));
const pageOf = (root, now = NOW) => lib.renderPage(modelOf(root, now));

/* ── the page is one offline file (AC-2087a) ───────────────────────────────────────────────────── */

test('red: REQ-2087 AC-2087a `run progress-report` writes <boards>/progress.html, self-contained, and names the five sections', (t) => {
  const dir = five(t);
  const r = run([], dir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^progress-report: wrote tasks\/progress\.html — 5 module\(s\), 2 seat\(s\) and 1 lane\(s\) running, \d+ phase\(s\) pending$/m);
  const html = readFileSync(join(dir, 'tasks', 'progress.html'), 'utf8');
  assert.match(html, /^<!doctype html>/);
  // nothing loaded from anywhere: no external stylesheet, script, font or image
  assert.doesNotMatch(html, /<link\s/i);
  assert.doesNotMatch(html, /<script[^>]*\ssrc=/i);
  assert.doesNotMatch(html, /<img\s/i);
  assert.doesNotMatch(html, /@import|url\(|https?:\/\//i);
  for (const id of ['modules', 'running', 'pending', 'status', 'flow']) assert.match(html, new RegExp(`<section id="${id}">`), `section ${id}`);
  // the footer says which file to trust
  assert.match(html, /The markdown boards under tasks\/ are the truth/);
});

test('REQ-2087 AC-2087a --out writes elsewhere, --json prints the data, a bad flag is a usage error (exit 2)', (t) => {
  const dir = five(t);
  const out = run(['--out', 'reports/pipeline.html'], dir);
  assert.equal(out.status, 0, out.stderr);
  assert.ok(existsSync(join(dir, 'reports', 'pipeline.html')));
  assert.ok(!existsSync(join(dir, 'tasks', 'progress.html')));
  const json = run(['--json'], dir);
  assert.equal(json.status, 0, json.stderr);
  const m = JSON.parse(json.stdout);
  assert.equal(m.totals.modules, 5);
  assert.ok(!existsSync(join(dir, 'tasks', 'progress.html')), '--json writes no page');
  const bad = run(['--nope'], dir);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /usage: .*progress-report(?:\.mjs)? \[--open\] \[--out <path>\] \[--json\] \[--root <dir>\]/);
  const noValue = run(['--out'], dir);
  assert.equal(noValue.status, 2);
});

/* ── section 1, modules (AC-2087b) ─────────────────────────────────────────────────────────────── */

test('red: REQ-2087 AC-2087b modules: one row per board with key, title, track, progress from the Status column, open rows, blocking findings and the board page', (t) => {
  const m = modelOf(five(t));
  assert.deepEqual(
    m.modules.map((r) => [r.key, r.track, r.percent, r.openRows, r.blocking, r.run]),
    [
      ['catalog', 'ADDITIVE', 100, 0, 0, 'closed'],
      ['notify', 'FULL', 0, 2, null, 'none'],
      ['orders', 'FULL', 50, 2, 1, 'active'],
      ['payments', 'FIX', 0, 3, 0, 'active'],
      ['search', 'SMALL', 0, 1, null, 'none'],
    ],
  );
  assert.equal(m.modules[2].title, 'Orders — build board');
  assert.equal(m.totals.rows, 12);
  assert.equal(m.totals.settled, 4);
  const html = lib.renderPage(m);
  // a board without a run log renders blocking as an em-dash, never 0
  const notify = html.slice(html.indexOf('<td><span class="mono">notify</span></td>'), html.indexOf('<td><span class="mono">orders</span></td>'));
  assert.match(notify, /<td>—<\/td><td><span class="tag dim">NO RUN LOG<\/span><\/td>/);
  // a rendered module page is linked when it exists; the markdown file is named when it does not
  assert.match(notify, /tasks\/notify\.md/);
});

test('REQ-2087 AC-2087b a module page rendered by board-render is linked from its row', (t) => {
  const dir = five(t);
  writeFileSync(join(dir, 'tasks', 'orders.html'), '<!doctype html><title>orders</title>', 'utf8');
  const html = pageOf(dir);
  assert.match(html, /<a class="mono" href="orders\.html">orders<\/a>/);
});

/* ── section 2, running (AC-2087c) ─────────────────────────────────────────────────────────────── */

test('red: REQ-2087 AC-2087c running: every running seat (seat, model, module, phase, start, elapsed) and every launched lane', (t) => {
  const m = modelOf(five(t));
  assert.deepEqual(
    m.running.seats.map((s) => [s.seat, s.model, s.module, s.phase, s.startedAt, s.elapsedMs]),
    [
      ['security-auditor', 'model-strong', 'orders', 'P4', '2026-02-01T10:10:00.000Z', 30 * 60000],
      ['module-builder', null, 'payments', 'P2', '2026-02-01T10:02:00.000Z', 38 * 60000],
    ],
  );
  assert.deepEqual(
    m.running.lanes.map((l) => [l.run, l.lane, l.status, l.account, l.rows, l.track, l.elapsedMs]),
    [['batch-1', 'lane-a', 'LAUNCHED', 'primary', ['T1', 'T2'], 'ADDITIVE', 70 * 60000]],
  );
  const html = lib.renderPage(m);
  assert.match(html, /2 seats and 1 lane run now\./);
  assert.match(html, /<td>security-auditor<\/td><td>model-strong<\/td>/);
  // the builder's step carries no model: an em-dash, not a guess
  assert.match(html, /<td>module-builder<\/td><td>—<\/td>/);
  assert.match(html, /<td>38 m<\/td>/);
  assert.match(html, /<td>1 h 10 m<\/td>/);
});

test('REQ-2087 AC-2087c a closed run and a DONE step run nothing; the empty section says so', (t) => {
  const dir = project(t, 2, { withLog: 1 });
  // close the one run: its RUNNING step is folded by a later DONE, then run.end
  writeFileSync(join(dir, '.pipeline', 'mod-01', 'run.jsonl'), JSON.stringify({ kind: 'step', ts: '2026-02-01T09:40:00.000Z', id: 'P2', status: 'DONE' }) + '\n' + JSON.stringify({ kind: 'run.end', ts: '2026-02-01T09:50:00.000Z', verdict: 'MERGE-READY' }) + '\n', { flag: 'a' });
  const m = modelOf(dir);
  assert.deepEqual(m.running, { seats: [], lanes: [] });
  const html = lib.renderPage(m);
  assert.match(html, /Nothing runs now\./);
  assert.match(html, /id="running-table-empty"/);
});

/* ── section 3, pending (AC-2087d) ─────────────────────────────────────────────────────────────── */

test('red: REQ-2087 AC-2087d pending: the next phases of each open run in flow order, the queued lanes, the gate queue', (t) => {
  const m = modelOf(five(t));
  assert.deepEqual(
    m.pending.phases.map((p) => [p.module, p.track, p.next.map((x) => x.id)]),
    [
      ['orders', 'FULL', ['5', '6', '6.5', '7']],
      ['payments', 'FIX', ['3', '6', '7']],
    ],
  );
  // the FIX track's review is the orchestrator's; the FULL track's is the reviewer's
  assert.deepEqual(m.pending.phases[1].next.find((x) => x.id === '6').seats, ['orchestrator']);
  assert.deepEqual(m.pending.phases[0].next.find((x) => x.id === '6').seats, ['module-reviewer']);
  assert.deepEqual(
    m.pending.lanes.map((l) => [l.lane, l.status, l.why, l.position]),
    [
      ['lane-b', 'DONE', 'merge queue', 1],
      ['lane-c', 'PLANNED', 'waits for a slot', null],
    ],
  );
  assert.deepEqual(m.pending.gate, [{ key: 'search', owed: ['P4 auditors ×4', 'P5 docs', 'P6 review', 'P7 close-out'] }]);
  const html = lib.renderPage(m);
  assert.match(html, /<td>1<\/td><td>P5 Docs<\/td><td>docs-maintainer<\/td>/);
  assert.match(html, /P4 auditors ×4 · P5 docs · P6 review · P7 close-out/);
});

test('REQ-2087 AC-2087d no open run, no orchestrator and no gate queue render as absent', (t) => {
  const m = modelOf(project(t, 1));
  assert.deepEqual(m.pending, { phases: [], lanes: [], gate: [], gateQueue: false });
  const html = lib.renderPage(m);
  assert.match(html, /No open run: no phase is pending\./);
  assert.match(html, /No orchestrator run under the runs folder/);
  assert.match(html, /No gate queue file\./);
});

/* ── section 4, pipeline status (AC-2087e) ─────────────────────────────────────────────────────── */

test('red: REQ-2087 AC-2087e status: the active track, the last gate, the hand-back verdict and the report-gate state per run', (t) => {
  const m = modelOf(five(t));
  assert.deepEqual(
    m.status.runs.map((r) => [r.module, r.track, r.run, r.verdict, r.lastGate?.result, r.lastGate?.figure, r.handback?.verdict ?? null, r.reportGate?.rowBlocks ?? null]),
    [
      ['catalog', 'ADDITIVE', 'closed', 'MERGE-READY', 'GREEN', '64/64', null, null],
      ['orders', 'FULL', 'active', null, 'GREEN', '118/118', null, null],
      ['payments', 'FIX', 'active', null, 'RED', '40/41', 'refused', 1],
    ],
  );
  assert.deepEqual(m.status.orchestrator, { paused: false, runs: [{ id: 'batch-1', approved: true, paused: false, lanes: { LAUNCHED: 1, DONE: 1, PLANNED: 1, MERGED: 1 }, maxLanes: 2 }] });
  const html = lib.renderPage(m);
  assert.match(html, /<span class="tag bad">REFUSED<\/span> <span class="mono">WEAK: tests\/payments\/refund\.test\.ts<\/span>/);
  assert.match(html, /<span class="tag warn">ROW BLOCKS 1<\/span>/);
  // a run without the two records shows em-dashes, not "clean" or 0
  const orders = html.slice(html.indexOf('<table id="status-table">')).split('<tr>').find((r) => r.includes('>orders<'));
  assert.match(orders, /<td>—<\/td><td>—<\/td>/);
  assert.match(html, /1 LAUNCHED, 1 DONE, 1 PLANNED, 1 MERGED/);
});

test('REQ-2087 AC-2087e a paused orchestrator and a run log that drifted are said', (t) => {
  const dir = five(t);
  writeFileSync(join(dir, '.pipeline', 'orchestrator', 'PAUSE'), '', 'utf8');
  writeFileSync(join(dir, '.pipeline', 'orders', 'run.jsonl'), '{"t":"mystery"}\nnot json\n', { flag: 'a' });
  const m = modelOf(dir);
  assert.equal(m.status.orchestrator.paused, true);
  const orders = m.status.runs.find((r) => r.module === 'orders');
  assert.equal(orders.corrupt, 1);
  assert.equal(orders.unrecognised, 1);
  const html = lib.renderPage(m);
  assert.match(html, /<span class="tag warn">PAUSED<\/span>/);
  assert.match(html, /1 corrupt · 1 unknown/);
});

/* ── section 5, planned flow (AC-2087f) ────────────────────────────────────────────────────────── */

test('red: REQ-2087 AC-2087f flow: one inline SVG of the active track, each phase done, running, passed, pending or skipped, with its seats', (t) => {
  const m = modelOf(five(t));
  assert.equal(m.flow.module, 'orders');
  assert.equal(m.flow.track, 'FULL');
  assert.deepEqual(
    m.flow.phases.map((p) => [p.id, p.state]),
    [['0', 'passed'], ['0.5', 'passed'], ['0.7', 'passed'], ['1', 'done'], ['2', 'done'], ['3', 'done'], ['3b', 'passed'], ['4', 'running'], ['5', 'pending'], ['6', 'pending'], ['6.5', 'pending'], ['7', 'pending']],
  );
  // the seats that worked the phase come from the log and the board, not only the table
  assert.deepEqual(m.flow.phases.find((p) => p.id === '4').seats, ['security-auditor', 'vuln-auditor']);
  const html = lib.renderPage(m);
  const svgs = html.match(/<svg class="flow"/g) ?? [];
  assert.equal(svgs.length, 1);
  assert.match(html, /<g class="phase running" data-phase="4" data-state="running">/);
  assert.match(html, /<g class="phase done" data-phase="2" data-state="done">/);
  assert.match(html, /<title>P4 Audit — running — security-auditor, vuln-auditor<\/title>/);
  assert.match(html, /The FULL track of orders \(open run\): 3 done, 1 running, 4 passed without a logged step, 4 pending, 0 skipped on this track\./);
});

test('REQ-2087 AC-2087f a reduced track marks the phases it does not run as skipped; no run shows the full pipeline pending', (t) => {
  const dir = five(t);
  // close the FULL run, so the FIX run is the active one
  writeFileSync(join(dir, '.pipeline', 'orders', 'run.jsonl'), JSON.stringify({ kind: 'run.end', ts: '2026-02-01T10:50:00.000Z', verdict: 'MERGE-READY' }) + '\n', { flag: 'a' });
  const fix = modelOf(dir).flow;
  assert.equal(fix.module, 'payments');
  assert.equal(fix.track, 'FIX');
  assert.deepEqual(fix.phases.filter((p) => p.state === 'skipped').map((p) => p.id), ['0', '0.7', '1', '3b', '4', '5', '6.5']);
  assert.equal(fix.phases.find((p) => p.id === '2').state, 'running');
  const none = modelOf(project(t, 1)).flow;
  assert.equal(none.module, null);
  assert.equal(none.source, 'no run');
  assert.ok(none.phases.every((p) => p.state === 'pending'));
  assert.match(lib.renderPage(modelOf(project(t, 1))), /No run has started: the full pipeline is shown, every phase pending\./);
});

/* ── zero, one, five and fifty modules (AC-2087g) ──────────────────────────────────────────────── */

test('red: REQ-2087 AC-2087g zero modules: the page renders, every section says what is absent, nothing is zeroed', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'progress-report-0-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const r = run([], dir);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /0 module\(s\), 0 seat\(s\) and 0 lane\(s\) running, 0 phase\(s\) pending/);
  const html = readFileSync(join(dir, 'tasks', 'progress.html'), 'utf8');
  assert.match(html, /<span>EMPTY<\/span>/);
  assert.match(html, /No module board under tasks\/\./);
  assert.match(html, /Nothing runs now\./);
  assert.match(html, /No run log under \.pipeline\/&lt;key&gt;\/run\.jsonl/);
  assert.doesNotMatch(html.slice(html.indexOf('<body')), /(?<![0-9])0%/, 'no section reports a zero percent nobody measured');
});

test('REQ-2087 AC-2087g one module without a run: one row, no running, no status row', (t) => {
  const m = modelOf(project(t, 1));
  assert.equal(m.modules.length, 1);
  assert.equal(m.modules[0].key, 'mod-01');
  assert.equal(m.modules[0].percent, 17);
  assert.equal(m.status.runs.length, 0);
  assert.match(lib.renderPage(m), /1 module board under tasks\/: 1 of 6 rows settled, 0 open runs\./);
});

test('REQ-2087 AC-2087g fifty modules with ten open runs: every module present, ten seats running, the page renders in under one second', (t) => {
  const dir = project(t, 50, { withLog: 10 });
  const started = process.hrtime.bigint();
  const { file, model } = lib.write({ root: dir, settings: profile.load(dir).settings, now: NOW, env });
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  assert.ok(ms < 1000, `render took ${ms.toFixed(0)} ms`);
  assert.equal(model.modules.length, 50);
  assert.equal(model.running.seats.length, 10);
  assert.equal(model.pending.phases.length, 10);
  const html = readFileSync(file, 'utf8');
  assert.equal((html.match(/<td><span class="mono">mod-\d\d<\/span><\/td>/g) ?? []).length, 50 + 10 + 10 * 7 + 10, 'one module cell per board row, running seat, pending phase (seven left on FULL after P2) and status row');
});

/* ── board-watch re-renders the page with features.progressReport on (AC-2087h) ────────────────── */

test('red: REQ-2087 AC-2087h board-watch --once writes the page when the key is on, and only when a source is newer than it', (t) => {
  const dir = five(t);
  const page = join(dir, 'tasks', 'progress.html');
  const watch = () => spawnSync(process.execPath, [WATCH, '--once', '--root', dir], { cwd: dir, encoding: 'utf8', env });
  const first = watch();
  assert.equal(first.status, 0, first.stderr);
  assert.ok(existsSync(page), 'first sweep renders the page');
  assert.match(first.stdout, /progress\.html/);
  const second = watch();
  assert.doesNotMatch(second.stdout, /progress\.html/, 'nothing changed: the page is not written again');
  // a board edit after the render makes the page stale
  const old = new Date(Date.now() - 60000);
  utimesSync(page, old, old);
  writeFileSync(join(dir, 'tasks', 'search.md'), '\n', { flag: 'a' });
  const third = watch();
  assert.match(third.stdout, /progress\.html/, 'a board edit re-renders the page');
  // an orchestrator state write too
  utimesSync(page, old, old);
  const state = join(dir, '.pipeline', 'orchestrator', 'runs', 'batch-1', 'state.json');
  writeFileSync(state, readFileSync(state, 'utf8'));
  assert.match(watch().stdout, /progress\.html/, 'an orchestrator state write re-renders the page');
});

test('REQ-2087 AC-2087h with the key off board-watch leaves the page alone; the command still writes it', (t) => {
  const dir = five(t);
  writeFileSync(join(dir, 'PIPELINE_PROFILE.md'), readFileSync(join(dir, 'PIPELINE_PROFILE.md'), 'utf8').replace('"progressReport": { "state": "on" }', '"progressReport": { "state": "off" }'));
  const r = spawnSync(process.execPath, [WATCH, '--once', '--root', dir], { cwd: dir, encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(join(dir, 'tasks', 'progress.html')));
  assert.equal(run([], dir).status, 0);
  assert.ok(existsSync(join(dir, 'tasks', 'progress.html')));
});

test('REQ-2087 features.progressReport is a registered key, off by default, in the registry and the template', () => {
  assert.deepEqual(profile.FEATURES.progressReport, { defaults: { state: 'off' }, requires: [] });
  assert.match(readFileSync(join(here, '..', 'PIPELINE_PROFILE.template.md'), 'utf8'), /"progressReport":\s*\{ "state": "off" \}/);
  const line = profile.feature(profile.DEFAULTS, 'progressReport').line;
  assert.equal(line, 'progressReport: not configured');
});

/* ── the data is text, never markup ────────────────────────────────────────────────────────────── */

test('REQ-2087 board and record content is escaped on the page', (t) => {
  const dir = project(t, 1);
  writeFileSync(join(dir, 'tasks', 'mod-01.md'), readFileSync(join(dir, 'tasks', 'mod-01.md'), 'utf8').replace('# Module 1 — build board', '# <script>alert(1)</script> — build board'));
  const html = pageOf(dir);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});
