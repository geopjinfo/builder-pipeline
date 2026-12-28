'use strict';
/**
 * The pipeline progress report — one offline HTML page for the whole project (REQ-2087).
 *
 * WHY. `board-render` writes one page per module board; `board-watch` keeps those pages fresh. No page shows the
 * project as a whole: which modules exist, how far each is, which seats and lanes run right now, what the pipeline
 * does next, and the flow the active track follows. A person who opens the repository after an hour away reads
 * five module pages and the orchestrator state file to answer those questions. This page answers them once.
 *
 * WHAT IT READS. The records the kit already writes, and nothing else:
 *   S1  <paths.boards>/*.md                        the module boards (board-parse.cjs)
 *   S2  <paths.runs>/<key>/run.jsonl               the run logs (run-log.cjs)
 *   S3  <paths.runs>/<key>/handback.json           the hand-back verdict (handback-check)
 *   S4  <paths.runs>/<key>/report-gate.json        the report gate's row-block counter
 *   S5  <orchestrator root>/runs/<run>/state.json  the orchestrator's lanes
 *   S6  <paths.boards>/_gate-queue.md              the lite-split gate queue (gate-queue.cjs)
 * Every source is optional. A source that is absent renders as absent (an em-dash, "no run log", "no orchestrator
 * run"), never as zero: a zero would be a measurement nobody took.
 *
 * WHAT IT IS NOT. Not a ledger. The markdown boards stay the truth; the page is a projection and its footer says so.
 * It writes one file, the page, and reads everything else.
 *
 *   gather({ root, settings, now, orchRoot })   impure: the sources from the records
 *   model(sources, { now })                      pure: the five sections as plain data
 *   renderPage(model)                            pure: the HTML
 *   report({ root, settings, now, orchRoot })    the three together; returns { html, model, sources }
 *   write({ root, settings, out, now })          the page on disk; returns its path
 *   stale({ root, settings, out })               is the page older than any source it reads (board-watch)
 */
const fs = require('node:fs');
const path = require('node:path');
const { parseBoard } = require('./board-parse.cjs');
const runLog = require('./run-log.cjs');

const DASH = '—';
const PAGE = 'progress.html';
/** How often an open page re-reads itself, as the module pages do. */
const REFRESH_SECONDS = 20;

/**
 * The pipeline's phases, in the order the playbook runs them, with the seats each phase involves. The source is the
 * phase table of `skills/build-module-pipeline.md`; the per-track lists are the `Phases:` lines of the track
 * playbooks (`skills/references/track-*.md`). A phase a track does not list renders as skipped for that track.
 */
const PHASES = [
  { id: '0', name: 'Index freshness', seats: ['orchestrator'] },
  { id: '0.5', name: 'Track selection', seats: ['orchestrator'] },
  { id: '0.7', name: 'Spec gate', seats: ['orchestrator'] },
  { id: '1', name: 'Plan', seats: ['module-planner'] },
  { id: '2', name: 'Code', seats: ['module-builder'] },
  { id: '3', name: 'Test', seats: ['module-tester'] },
  { id: '3b', name: 'Drift', seats: ['orchestrator'] },
  { id: '4', name: 'Audit', seats: ['standards-auditor', 'security-auditor', 'vuln-auditor', 'invariant-auditor'] },
  { id: '5', name: 'Docs', seats: ['docs-maintainer'] },
  { id: '6', name: 'Review', seats: ['module-reviewer'] },
  { id: '6.5', name: 'Behavioural gate', seats: ['orchestrator'] },
  { id: '7', name: 'Close-out', seats: ['orchestrator'] },
];
const TRACK_PHASES = {
  FULL: PHASES.map((p) => p.id),
  ADDITIVE: ['0.5', '2', '3', '4', '6', '7'],
  FIX: ['0.5', '2', '3', '6', '7'],
  MEDIUM: ['0.5', '2', '3', '4', '7'],
  SMALL: ['0.5', '2', '3', '7'],
  SOLO: ['0.5', '2', '3', '7'],
};
/** The seats a reduced track uses where the full pipeline uses several or another. */
const TRACK_SEATS = {
  ADDITIVE: { 4: ['security-auditor'], 6: ['orchestrator'] },
  FIX: { 6: ['orchestrator'] },
  MEDIUM: { 4: ['invariant-auditor'] },
  SOLO: { 2: ['orchestrator'] },
};

/** Lane statuses that hold a live worker, and the ones that wait for a slot (orch-state.cjs). */
const LANE_RUNNING = new Set(['LAUNCHED', 'STALLED', 'MERGING']);
const LANE_PENDING = new Set(['PLANNED', 'CLAIMED', 'QUEUED', 'PAUSED']);

const RUNNING_STATUS = /^(RUNNING|IN-PROGRESS|STARTED|ACTIVE)/i;
const DONE_STATUS = /^(DONE|GREEN|PASS|COMPLETED|MERGE-READY|SHIPPED)/i;
const SKIPPED_STATUS = /^(SKIPPED|DROPPED|N\/A)/i;

/* ───────────────────────────────────────────── reading ───────────────────────────────────────── */

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

const mtime = (file) => {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return null;
  }
};

/** `P4a` → `4`, `P6.5` → `6.5`, `3b` → `3b`; anything else null. */
function phaseIdOf(value) {
  const m = /^P?([0-9]+(?:\.[0-9]+)?b?)/i.exec(String(value ?? '').trim());
  return m ? m[1] : null;
}

/** The orchestrator root: `BUILDER_ORCH_DIR`, else `<root>/<paths.runs>/orchestrator`. No git call: a page render reads. */
function orchRootOf(root, settings, env = process.env) {
  if (env.BUILDER_ORCH_DIR) return path.resolve(env.BUILDER_ORCH_DIR);
  return path.join(root, settings.paths?.runs ?? '.pipeline', 'orchestrator');
}

const boardFiles = (boardsDir) =>
  fs.existsSync(boardsDir)
    ? fs
        .readdirSync(boardsDir)
        .filter((f) => f.endsWith('.md') && !f.startsWith('_') && f !== 'README.md')
        .sort()
    : [];

/**
 * The sources from the records. `root` is the project; `settings` the loaded §16 (defaults when absent).
 * Nothing here judges; the model below does.
 */
function gather({ root, settings = {}, now = Date.now(), orchRoot = null, env = process.env } = {}) {
  const boardsRel = settings.paths?.boards ?? 'tasks';
  const runsRel = settings.paths?.runs ?? '.pipeline';
  const boardsDir = path.resolve(root, boardsRel);
  const runsDir = path.resolve(root, runsRel);
  const out = { root, boardsRel, runsRel, now, modules: [], orchestrator: { present: false, runs: [] }, gateQueue: null, problems: [] };

  for (const f of boardFiles(boardsDir)) {
    const key = f.replace(/\.md$/, '');
    const boardPath = path.join(boardsDir, f);
    let board;
    try {
      board = parseBoard(fs.readFileSync(boardPath, 'utf8'));
    } catch (e) {
      out.problems.push(`${boardsRel}/${f}: ${String(e.message).split('\n')[0]}`);
      continue;
    }
    const runDir = path.join(runsDir, key);
    const logFile = path.join(runDir, 'run.jsonl');
    const log = fs.existsSync(logFile) ? runLog.read(logFile) : null;
    out.modules.push({
      key,
      file: `${boardsRel}/${f}`,
      page: fs.existsSync(path.join(boardsDir, `${key}.html`)) ? `${key}.html` : null,
      board,
      log,
      handback: readJson(path.join(runDir, 'handback.json')),
      reportGate: readJson(path.join(runDir, 'report-gate.json')),
    });
  }

  const orch = orchRoot ? path.resolve(orchRoot) : orchRootOf(root, settings, env);
  const orchRuns = path.join(orch, 'runs');
  if (fs.existsSync(orchRuns)) {
    out.orchestrator.present = true;
    out.orchestrator.paused = fs.existsSync(path.join(orch, 'PAUSE'));
    for (const id of fs.readdirSync(orchRuns, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
      const state = readJson(path.join(orchRuns, id, 'state.json'));
      if (!state) continue;
      out.orchestrator.runs.push({ id: state.runId || id, state });
    }
  }

  const queueFile = path.join(boardsDir, '_gate-queue.md');
  if (fs.existsSync(queueFile)) {
    try {
      out.gateQueue = require('./gate-queue.cjs').parse(fs.readFileSync(queueFile, 'utf8'));
    } catch (e) {
      out.problems.push(`${boardsRel}/_gate-queue.md: ${String(e.message).split('\n')[0]}`);
    }
  }
  return out;
}

/* ───────────────────────────────────────────── the model ─────────────────────────────────────── */

const upper = (v) => (typeof v === 'string' && v.trim() ? v.trim().toUpperCase() : null);

/** The track a module runs: the run log's `run.start`, else the board header. */
const trackOf = (m) => upper(m.log?.run?.track) ?? upper(m.board.header.track);

/** The run state of a module: `none` (no log), `active` (open log), `closed` (run.end). */
const runStateOf = (m) => (!m.log ? 'none' : m.log.end ? 'closed' : m.log.run ? 'active' : 'logged');

/** Steps still running: a `step` with a running status and no later `DONE` for the same id (run-log folds those). */
const runningSteps = (m) => (m.log && !m.log.end ? m.log.steps.filter((s) => RUNNING_STATUS.test(String(s.status ?? ''))) : []);

const elapsed = (from, now) => {
  const t = Date.parse(from ?? '');
  return Number.isFinite(t) && now >= t ? now - t : null;
};

/** One module row (section 1). */
function moduleRow(m) {
  const t = m.board.totals;
  const open = m.log ? m.log.findings.filter((f) => !f.closedBy) : [];
  return {
    key: m.key,
    title: m.board.header.title ?? m.key,
    track: trackOf(m),
    branch: m.board.header.branch ?? null,
    settled: t.settled,
    doing: t.doing,
    total: t.total,
    percent: t.total > 0 ? Math.round((t.settled / t.total) * 100) : null,
    openRows: t.total - t.settled,
    blocking: m.log ? open.filter((f) => /^BLOCKER/i.test(String(f.sev ?? f.severity ?? ''))).length : null,
    findingsOpen: m.log ? open.length : null,
    run: runStateOf(m),
    verdict: m.log?.end ? upper(m.log.end.verdict) ?? 'CLOSED' : null,
    page: m.page,
    file: m.file,
    unrecognised: m.board.unrecognised.length + (m.board.uncounted || []).length,
  };
}

/** Section 2: every seat and lane that runs now. */
function running(sources) {
  const seats = [];
  for (const m of sources.modules) {
    for (const s of runningSteps(m)) {
      seats.push({
        kind: 'seat',
        seat: s.seat ?? null,
        model: s.model ?? null,
        module: m.key,
        phase: s.phase ?? s.id ?? null,
        title: s.title ?? null,
        startedAt: s.ts ?? null,
        elapsedMs: elapsed(s.ts, sources.now),
      });
    }
  }
  const lanes = [];
  for (const r of sources.orchestrator.runs) {
    for (const [name, l] of Object.entries(r.state.lanes || {})) {
      if (!LANE_RUNNING.has(l.status)) continue;
      const started = l.timings?.launchedAt ?? l.timings?.claimedAt ?? null;
      lanes.push({
        kind: 'lane',
        run: r.id,
        lane: name,
        status: l.status,
        account: l.account ?? l.seat ?? null,
        rows: l.rows ?? [],
        track: upper(l.track),
        level: l.level ?? null,
        startedAt: started,
        elapsedMs: elapsed(started, sources.now),
        stallReason: l.stallReason ?? null,
      });
    }
  }
  return { seats, lanes };
}

/** The phase ids a run has logged a step for: the latest status and the seats that worked them. */
function loggedPhases(m) {
  const out = new Map();
  for (const s of m.log?.steps ?? []) {
    const id = phaseIdOf(s.phase) ?? phaseIdOf(s.id);
    if (!id) continue;
    const status = String(s.status ?? '');
    const entry = out.get(id) ?? { status: null, seats: [] };
    if (s.seat && !entry.seats.includes(s.seat)) entry.seats.push(s.seat);
    // running wins over done for a phase with several steps (an audit of four seats, one still out)
    if (!entry.status || RUNNING_STATUS.test(status) || (!RUNNING_STATUS.test(entry.status) && DONE_STATUS.test(status))) entry.status = status;
    out.set(id, entry);
  }
  return out;
}

/** The board's own `phase:status` rows, by phase id. */
function boardPhases(m) {
  const out = new Map();
  for (const p of m.board.phases) {
    const id = phaseIdOf(p.phase);
    if (id) out.set(id, p);
  }
  return out;
}

/**
 * The phases of one run in flow order, each `done`, `running`, `passed`, `pending` or `skipped`, with its seats.
 * The run log says what happened; the board's `phase:status` block is the expectation; the track decides what is
 * skipped. A phase before the furthest done or running one that neither recorded is `passed`: the run went by it
 * (the orchestrator's free checks log no step as a rule), and the page says "no step logged" rather than "pending".
 */
function runPhases(m) {
  const track = trackOf(m);
  const inTrack = new Set(TRACK_PHASES[track] ?? TRACK_PHASES.FULL);
  const logged = loggedPhases(m);
  const declared = boardPhases(m);
  const first = PHASES.map((p, i) => {
    const seats = TRACK_SEATS[track]?.[p.id] ?? p.seats;
    const row = declared.get(p.id);
    const entry = logged.get(p.id);
    let state;
    if (entry && RUNNING_STATUS.test(entry.status)) state = 'running';
    else if (entry && DONE_STATUS.test(entry.status)) state = 'done';
    else if (row && RUNNING_STATUS.test(row.status)) state = 'running';
    else if (row && DONE_STATUS.test(row.status)) state = 'done';
    else if (row && SKIPPED_STATUS.test(row.status)) state = 'skipped';
    else if (!inTrack.has(p.id) && !row) state = 'skipped';
    else state = 'pending';
    const worked = [...new Set([...(row?.seat ? [row.seat] : []), ...(entry?.seats ?? [])])];
    return { index: i, id: p.id, name: p.name, seats: worked.length ? worked : seats, state, verdict: row?.verdict && row.verdict !== DASH ? row.verdict : null, recorded: Boolean(entry || row) };
  });
  const furthest = first.reduce((a, p) => (p.state === 'done' || p.state === 'running' ? p.index : a), -1);
  return first.map(({ index, recorded, ...p }) => (p.state === 'pending' && !recorded && index < furthest ? { ...p, state: 'passed' } : p));
}

/** Section 3: what the pipeline does next, in order. */
function pending(sources) {
  const phases = [];
  for (const m of sources.modules) {
    if (runStateOf(m) !== 'active') continue;
    const next = runPhases(m).filter((p) => p.state === 'pending');
    phases.push({ module: m.key, track: trackOf(m), next: next.map((p) => ({ id: p.id, name: p.name, seats: p.seats })) });
  }
  const lanes = [];
  for (const r of sources.orchestrator.runs) {
    const queue = r.state.mergeQueue || [];
    for (const name of queue) {
      const l = r.state.lanes?.[name];
      lanes.push({ run: r.id, lane: name, why: 'merge queue', position: queue.indexOf(name) + 1, status: l?.status ?? null, rows: l?.rows ?? [], account: l?.account ?? l?.seat ?? null });
    }
    for (const [name, l] of Object.entries(r.state.lanes || {})) {
      if (!LANE_PENDING.has(l.status) || queue.includes(name)) continue;
      lanes.push({ run: r.id, lane: name, why: l.status === 'PAUSED' ? 'paused' : 'waits for a slot', position: null, status: l.status, rows: l.rows ?? [], account: l.account ?? l.seat ?? null });
    }
  }
  const gate = [];
  if (sources.gateQueue) {
    let gq = null;
    try {
      gq = require('./gate-queue.cjs');
    } catch {
      gq = null;
    }
    for (const mod of sources.gateQueue.modules || []) {
      if (mod.status !== 'BUILT-UNGATED') continue;
      const owed = Object.entries(mod.phases || {})
        .filter(([, e]) => e?.status !== 'DONE')
        .map(([p]) => (gq ? gq.PHASE_NAMES[p] ?? p : p));
      gate.push({ key: mod.key, owed });
    }
  }
  return { phases, lanes, gate, gateQueue: Boolean(sources.gateQueue) };
}

/** Section 4: the state of each run. */
function status(sources) {
  const runs = [];
  for (const m of sources.modules) {
    if (!m.log) continue;
    const gates = [...m.log.gatesLatest].sort((a, b) => String(b.ts ?? '').localeCompare(String(a.ts ?? '')));
    const last = gates[0] ?? null;
    runs.push({
      module: m.key,
      track: trackOf(m),
      run: runStateOf(m),
      verdict: m.log.end ? upper(m.log.end.verdict) ?? 'CLOSED' : null,
      lastGate: last ? { gate: last.gate ?? null, result: upper(last.result), figure: last.figure ?? null, at: last.ts ?? null } : null,
      handback: m.handback ? { verdict: m.handback.verdict ?? null, reasons: m.handback.reasons ?? [], at: m.handback.writtenAt ?? null } : null,
      reportGate: m.reportGate ? { rowBlocks: Number(m.reportGate.rowBlocks) || 0 } : null,
      lastEventAt: m.log.lastEventAt,
      corrupt: m.log.corrupt,
      unrecognised: m.log.unrecognised,
    });
  }
  const orch = sources.orchestrator.present
    ? {
        paused: Boolean(sources.orchestrator.paused),
        runs: sources.orchestrator.runs.map((r) => {
          const counts = {};
          for (const l of Object.values(r.state.lanes || {})) counts[l.status || 'UNKNOWN'] = (counts[l.status || 'UNKNOWN'] || 0) + 1;
          return { id: r.id, approved: Boolean(r.state.approved), paused: Boolean(r.state.paused), lanes: counts, maxLanes: r.state.maxLanes ?? null };
        }),
      }
    : null;
  return { runs, orchestrator: orch };
}

/**
 * Section 5: the planned flow. The active track is the first open run's; with no open run, the last closed run's;
 * with no run at all, FULL as the pipeline's own shape, every phase pending.
 */
function flow(sources) {
  const active = sources.modules.find((m) => runStateOf(m) === 'active') ?? [...sources.modules].reverse().find((m) => runStateOf(m) === 'closed') ?? null;
  const track = active ? trackOf(active) ?? 'FULL' : 'FULL';
  const phases = active
    ? runPhases(active)
    : PHASES.map((p) => ({ id: p.id, name: p.name, seats: p.seats, state: 'pending', verdict: null }));
  return { module: active?.key ?? null, track, source: active ? (runStateOf(active) === 'active' ? 'open run' : 'last closed run') : 'no run', phases };
}

/** The five sections as plain data. Pure over the gathered sources. */
function model(sources) {
  const modules = sources.modules.map(moduleRow);
  const run = running(sources);
  const total = modules.reduce((a, m) => a + m.total, 0);
  const settled = modules.reduce((a, m) => a + m.settled, 0);
  return {
    generatedAt: new Date(sources.now).toISOString(),
    boardsRel: sources.boardsRel,
    runsRel: sources.runsRel,
    totals: { modules: modules.length, rows: total, settled, percent: total > 0 ? Math.round((settled / total) * 100) : null, active: modules.filter((m) => m.run === 'active').length },
    modules,
    running: run,
    pending: pending(sources),
    status: status(sources),
    flow: flow(sources),
    problems: sources.problems,
  };
}

/* ───────────────────────────────────────────── rendering ─────────────────────────────────────── */

/** Record content is DATA. It becomes text on the page, never markup. */
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** An absent value is an em-dash. Never `0`, never an empty cell. */
const or = (v) => (v === null || v === undefined || v === '' ? DASH : esc(v));
const pct = (n) => (typeof n === 'number' ? `${n}%` : DASH);
const count = (n) => (typeof n === 'number' ? String(n) : DASH);
const clock = (iso) => (typeof iso === 'string' && iso.length >= 16 ? esc(iso.slice(0, 16).replace('T', ' ')) : DASH);
const duration = (ms) => {
  if (typeof ms !== 'number' || ms < 0) return DASH;
  const min = Math.round(ms / 60000);
  if (min < 1) return '< 1 m';
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} m` : `${min} m`;
};

/** Status vocabulary → a chip class. Unknown statuses get the neutral chip, never a green one. */
const tag = (value) => {
  const s = String(value ?? '').toUpperCase();
  if (!s) return DASH;
  const family = /^(DONE|GREEN|PASS|CLEAN|MERGE-READY|MERGED|COMPLETED|CLOSED)/.test(s)
    ? 'ok'
    : /^(RUNNING|IN-PROGRESS|LAUNCHED|MERGING|ACTIVE|OPEN RUN)/.test(s)
      ? 'run'
      : /^(PLANNED|CLAIMED|QUEUED|PAUSED|PENDING|PASSED|WARNING|PARTIAL|NOT CONFIGURED|DEFERRED)/.test(s)
        ? 'warn'
        : /^(RED|FAIL|BLOCK|REFUSED|STALLED|STOPPED|FAILED|ESCALATE|CHANGES)/.test(s)
          ? 'bad'
          : 'dim';
  return `<span class="tag ${family}">${esc(s)}</span>`;
};

const meter = (percent) => (typeof percent === 'number' ? `<span class="meter" title="${percent}%"><i style="width:${percent}%"></i></span> ${percent}%` : DASH);

const table = (id, columns, rows, empty) => {
  if (rows.length === 0) return `<p class="empty" id="${id}-empty">${esc(empty)}</p>`;
  const head = columns.map((c) => `<th>${esc(c)}</th>`).join('');
  return `<div class="scroll"><table id="${id}"><thead><tr>${head}</tr></thead><tbody>\n${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('\n')}\n</tbody></table></div>`;
};

const section = (id, n, title, lede, body) => `<section id="${id}"><h2><span class="n">${n}</span> ${esc(title)}</h2>${lede ? `<p class="lede">${esc(lede)}</p>` : ''}\n${body}\n</section>`;

const STYLE = `:root{--bg:#f6f7f9;--panel:#fff;--ink:#1d2330;--dim:#6b7383;--line:#dde1e8;--ok:#1f8a4c;--run:#2563c9;--warn:#b7791f;--bad:#c23b3b;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{--bg:#121519;--panel:#1a1f27;--ink:#e6e9ef;--dim:#98a1b3;--line:#2b323f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:24px 20px 48px}
.status{font-family:var(--mono);font-size:12px;letter-spacing:1px;color:var(--dim);display:flex;gap:14px;flex-wrap:wrap}
h1{font-size:24px;margin:8px 0 4px}h2{font-size:16px;margin:28px 0 8px;display:flex;align-items:center;gap:10px}
h2 .n{display:inline-flex;width:24px;height:24px;border-radius:50%;background:var(--ink);color:var(--bg);font-size:12px;align-items:center;justify-content:center}
.lede{color:var(--dim);margin:0 0 10px;max-width:90ch}
.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{padding:8px 10px;text-align:left;vertical-align:top;border-top:1px solid var(--line)}
thead th{border-top:0;font-family:var(--mono);font-size:11px;letter-spacing:1px;color:var(--dim);text-transform:uppercase}
td.key,.mono{font-family:var(--mono);font-size:12.5px}
.tag{display:inline-block;padding:1px 8px;border-radius:999px;font-family:var(--mono);font-size:11px;letter-spacing:.5px;border:1px solid var(--line);color:var(--dim)}
.tag.ok{color:var(--ok);border-color:var(--ok)}.tag.run{color:var(--run);border-color:var(--run)}.tag.warn{color:var(--warn);border-color:var(--warn)}.tag.bad{color:var(--bad);border-color:var(--bad)}
.meter{display:inline-block;width:120px;height:8px;border-radius:4px;background:var(--line);vertical-align:middle;overflow:hidden}.meter i{display:block;height:100%;background:var(--ok)}
.big{height:12px;width:100%;margin:10px 0 0}
.empty{color:var(--dim);font-style:italic;border:1px dashed var(--line);border-radius:10px;padding:10px 14px;background:var(--panel)}
.warnbox{border:1px solid var(--warn);border-radius:10px;padding:10px 14px;color:var(--warn);background:var(--panel)}
svg.flow{width:100%;height:auto;display:block;background:var(--panel);border:1px solid var(--line);border-radius:10px}
svg.flow text{font-family:var(--mono);font-size:11px;fill:var(--ink)}svg.flow .seat{font-size:9.5px;fill:var(--dim)}
svg.flow rect.done{fill:var(--ok);fill-opacity:.15;stroke:var(--ok)}svg.flow rect.running{fill:var(--run);fill-opacity:.15;stroke:var(--run);stroke-width:2}
svg.flow rect.pending{fill:none;stroke:var(--line)}svg.flow rect.passed{fill:var(--line);fill-opacity:.5;stroke:var(--line)}svg.flow rect.skipped{fill:none;stroke:var(--line);stroke-dasharray:4 3}
svg.flow text.skipped,svg.flow text.skipped+text{fill:var(--dim);opacity:.6}svg.flow line{stroke:var(--line);stroke-width:1.5}
.legend{color:var(--dim);font-size:12px;margin:6px 0 0}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 4px 0 10px;vertical-align:middle;border:1px solid var(--line)}
.legend i.done{background:var(--ok)}.legend i.running{background:var(--run)}.legend i.skipped{border-style:dashed}.legend i.passed{background:var(--line)}
.foot{color:var(--dim);font-size:12.5px;margin-top:28px;max-width:90ch;border-top:1px solid var(--line);padding-top:12px}
.age{color:var(--ok)}.age.stale{color:var(--warn)}`;

function renderModules(m) {
  const rows = m.modules.map((r) => [
    r.page ? `<a class="mono" href="${esc(r.page)}">${esc(r.key)}</a>` : `<span class="mono">${esc(r.key)}</span>`,
    esc(r.title),
    r.track ? tag(r.track) : DASH,
    meter(r.percent),
    `${count(r.settled)} / ${count(r.total)}`,
    count(r.openRows),
    r.blocking === null ? DASH : r.blocking === 0 ? '0' : `<span class="tag bad">${r.blocking}</span>`,
    r.run === 'none' ? '<span class="tag dim">NO RUN LOG</span>' : r.run === 'closed' ? tag(r.verdict) : tag('OPEN RUN'),
    r.page ? `<a href="${esc(r.page)}">${esc(r.page)}</a>` : `<span class="mono">${esc(r.file)}</span>`,
  ]);
  const lede = m.modules.length
    ? `${m.totals.modules} module board${m.totals.modules === 1 ? '' : 's'} under ${m.boardsRel}/: ${m.totals.settled} of ${m.totals.rows} rows settled, ${m.totals.active} open run${m.totals.active === 1 ? '' : 's'}.`
    : `No module board under ${m.boardsRel}/.`;
  return section(
    'modules',
    1,
    'Modules',
    lede,
    (typeof m.totals.percent === 'number' ? `<span class="meter big"><i style="width:${m.totals.percent}%"></i></span>` : '') +
      table('modules-table', ['Module', 'Title', 'Track', 'Progress', 'Settled', 'Open rows', 'Blocking', 'Run', 'Board page'], rows, `No module board under ${m.boardsRel}/ — a board is ${m.boardsRel}/<key>.md.`),
  );
}

function renderRunning(m) {
  const seats = m.running.seats.map((s) => [
    `<span class="tag run">SEAT</span>`,
    or(s.seat),
    or(s.model),
    `<span class="mono">${esc(s.module)}</span>`,
    or(s.phase),
    or(s.title),
    clock(s.startedAt),
    duration(s.elapsedMs),
  ]);
  const lanes = m.running.lanes.map((l) => [
    tag(l.status),
    or(l.account),
    DASH,
    `<span class="mono">${esc(l.run)}/${esc(l.lane)}</span>`,
    l.track ? `${esc(l.track)}${l.level ? ` · ${esc(l.level)}` : ''}` : or(l.level),
    l.rows.length ? `rows ${esc(l.rows.join(', '))}${l.stallReason ? ` · ${esc(l.stallReason)}` : ''}` : or(l.stallReason),
    clock(l.startedAt),
    duration(l.elapsedMs),
  ]);
  const rows = [...seats, ...lanes];
  const lede = rows.length ? `${seats.length} seat${seats.length === 1 ? '' : 's'} and ${lanes.length} lane${lanes.length === 1 ? '' : 's'} run now.` : 'Nothing runs now.';
  return section('running', 2, 'Running', lede, table('running-table', ['Kind', 'Seat / account', 'Model', 'Module / lane', 'Phase / track', 'Work', 'Started (UTC)', 'Elapsed'], rows, 'No seat and no lane runs now: no open run log carries a running step, and no orchestrator lane is launched.'));
}

function renderPending(m) {
  const p = m.pending;
  const phaseRows = p.phases.flatMap((r) =>
    r.next.length
      ? r.next.map((ph, i) => [`<span class="mono">${esc(r.module)}</span>`, r.track ? tag(r.track) : DASH, `${i + 1}`, `P${esc(ph.id)} ${esc(ph.name)}`, esc(ph.seats.join(', '))])
      : [[`<span class="mono">${esc(r.module)}</span>`, r.track ? tag(r.track) : DASH, DASH, 'no phase left — close-out is the next write', DASH]],
  );
  const laneRows = p.lanes.map((l) => [`<span class="mono">${esc(l.run)}/${esc(l.lane)}</span>`, tag(l.status), esc(l.why), l.position === null ? DASH : String(l.position), l.rows.length ? esc(l.rows.join(', ')) : DASH, or(l.account)]);
  const gateRows = p.gate.map((g) => [`<span class="mono">${esc(g.key)}</span>`, g.owed.length ? esc(g.owed.join(' · ')) : 'nothing owed']);
  return section(
    'pending',
    3,
    'Pending',
    `${phaseRows.length} phase row${phaseRows.length === 1 ? '' : 's'} across the open runs, ${laneRows.length} lane${laneRows.length === 1 ? '' : 's'} waiting, ${gateRows.length} module${gateRows.length === 1 ? '' : 's'} in the gate queue.`,
    `<h3>Next phases of each open run</h3>${table('pending-phases', ['Module', 'Track', 'Order', 'Phase', 'Seats'], phaseRows, 'No open run: no phase is pending.')}` +
      `<h3>Queued lanes</h3>${table('pending-lanes', ['Lane', 'Status', 'Why it waits', 'Merge position', 'Rows', 'Account'], laneRows, m.status.orchestrator ? 'No lane waits: every orchestrator lane runs or is merged.' : 'No orchestrator run under the runs folder — lanes are not in use.')}` +
      `<h3>Gate queue</h3>${table('pending-gate', ['Module', 'Owed'], gateRows, p.gateQueue ? 'Nothing built lite waits for its gate batch.' : 'No gate queue file.')}`,
  );
}

function renderStatus(m) {
  const s = m.status;
  const rows = s.runs.map((r) => [
    `<span class="mono">${esc(r.module)}</span>`,
    r.track ? tag(r.track) : DASH,
    r.run === 'closed' ? tag(r.verdict) : r.run === 'active' ? tag('OPEN RUN') : '<span class="tag dim">LOG WITHOUT RUN.START</span>',
    r.lastGate ? `${esc(r.lastGate.gate ?? '')} ${tag(r.lastGate.result)}${r.lastGate.figure ? ` <span class="mono">${esc(r.lastGate.figure)}</span>` : ''}` : DASH,
    r.handback ? `${tag(r.handback.verdict)}${r.handback.reasons.length ? ` <span class="mono">${esc(r.handback.reasons.join('; '))}</span>` : ''}` : DASH,
    r.reportGate ? (r.reportGate.rowBlocks > 0 ? `<span class="tag warn">ROW BLOCKS ${r.reportGate.rowBlocks}</span>` : '<span class="tag dim">RECORD, 0 BLOCKS</span>') : DASH,
    clock(r.lastEventAt),
    r.corrupt || r.unrecognised ? `<span class="tag bad">${r.corrupt} corrupt · ${r.unrecognised} unknown</span>` : '0',
  ]);
  let orch = '';
  if (s.orchestrator) {
    const orows = s.orchestrator.runs.map((r) => [
      `<span class="mono">${esc(r.id)}</span>`,
      r.paused || s.orchestrator.paused ? tag('PAUSED') : r.approved ? tag('APPROVED') : tag('AWAITS APPROVAL'),
      esc(Object.entries(r.lanes).map(([k, n]) => `${n} ${k}`).join(', ') || 'no lanes'),
      count(r.maxLanes),
    ]);
    orch = `<h3>Orchestrator runs</h3>${table('status-orchestrator', ['Run', 'State', 'Lanes', 'Max lanes'], orows, 'The orchestrator root exists but holds no run with a state file.')}`;
  } else {
    orch = `<h3>Orchestrator runs</h3><p class="empty" id="status-orchestrator-empty">No orchestrator root under ${esc(m.runsRel)}/orchestrator/ — the batch orchestrator is not in use here.</p>`;
  }
  return section(
    'status',
    4,
    'Pipeline status',
    `${s.runs.length} run log${s.runs.length === 1 ? '' : 's'} under ${m.runsRel}/. The hand-back verdict is handback.json; the report-gate state is report-gate.json; both live in the run folder.`,
    table('status-table', ['Module', 'Active track', 'Run', 'Last gate', 'Hand-back', 'Report gate', 'Last event (UTC)', 'Log problems'], rows, `No run log under ${m.runsRel}/<key>/run.jsonl — no run has started here.`) + orch,
  );
}

/** One inline SVG: the phases of the active track in a row, each marked done, running, pending or skipped. */
function renderFlowSvg(flowModel) {
  const W = 92;
  const GAP = 14;
  const H = 96;
  const n = flowModel.phases.length;
  const width = n * W + (n - 1) * GAP + 20;
  const parts = [];
  flowModel.phases.forEach((p, i) => {
    const x = 10 + i * (W + GAP);
    parts.push(`<g class="phase ${p.state}" data-phase="${esc(p.id)}" data-state="${p.state}">`);
    parts.push(`<rect class="${p.state}" x="${x}" y="12" width="${W}" height="46" rx="8"/>`);
    parts.push(`<text class="${p.state}" x="${x + W / 2}" y="30" text-anchor="middle">P${esc(p.id)}</text>`);
    parts.push(`<text x="${x + W / 2}" y="46" text-anchor="middle">${esc(p.name.length > 13 ? `${p.name.slice(0, 12)}…` : p.name)}</text>`);
    const seats = p.seats.length > 2 ? `${p.seats.length} seats` : p.seats.join(', ');
    parts.push(`<text class="seat" x="${x + W / 2}" y="76" text-anchor="middle">${esc(seats.length > 15 ? `${seats.slice(0, 14)}…` : seats)}</text>`);
    parts.push(`<title>P${esc(p.id)} ${esc(p.name)} — ${p.state}${p.verdict ? ` — ${esc(p.verdict)}` : ''} — ${esc(p.seats.join(', '))}</title>`);
    parts.push('</g>');
    if (i < n - 1) parts.push(`<line x1="${x + W}" y1="35" x2="${x + W + GAP}" y2="35"/>`);
  });
  return `<svg class="flow" viewBox="0 0 ${width} ${H}" role="img" aria-label="planned flow, ${esc(flowModel.track)} track">${parts.join('')}</svg>`;
}

function renderFlow(m) {
  const f = m.flow;
  const counts = f.phases.reduce((a, p) => ((a[p.state] = (a[p.state] || 0) + 1), a), {});
  const lede = f.module
    ? `The ${f.track} track of ${f.module} (${f.source}): ${counts.done || 0} done, ${counts.running || 0} running, ${counts.passed || 0} passed without a logged step, ${counts.pending || 0} pending, ${counts.skipped || 0} skipped on this track.`
    : 'No run has started: the full pipeline is shown, every phase pending.';
  const legend = `<p class="legend">Legend:<i class="done"></i>done<i class="running"></i>running<i class="passed"></i>passed, no step logged<i></i>pending<i class="skipped"></i>skipped on this track. Hover a phase for its seats.</p>`;
  const rows = f.phases.map((p) => [`P${esc(p.id)}`, esc(p.name), tag(p.state), esc(p.seats.join(', ')), or(p.verdict)]);
  return section('flow', 5, 'Planned flow', lede, renderFlowSvg(f) + legend + `<details><summary>phases as a table</summary>${table('flow-table', ['Phase', 'Name', 'State', 'Seats', 'Verdict'], rows, '')}</details>`);
}

/** The page. Self-contained: no stylesheet, script, font or image is loaded from anywhere. */
function renderPage(m) {
  const problems = m.problems.length ? `<p class="warnbox"><b>${m.problems.length} record(s) could not be read</b> — ${m.problems.map(esc).join('; ')}. The page shows the rest.</p>` : '';
  const state = m.running.seats.length || m.running.lanes.length ? 'PIPELINE RUNNING' : m.totals.active ? 'RUN OPEN, NOTHING RUNS' : m.totals.modules ? 'IDLE' : 'EMPTY';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>pipeline progress</title>
<!-- The page reloads itself so an open window follows the run. board-watch re-renders the file underneath it when
     features.progressReport is on; this only re-reads what is already on disk and reaches nothing off the page. -->
<meta http-equiv="refresh" content="${REFRESH_SECONDS}">
<style>${STYLE}</style></head>
<body><div class="wrap">
<div class="status"><span>${esc(state)}</span><span>${m.totals.modules} MODULE${m.totals.modules === 1 ? '' : 'S'}</span><span>RENDERED ${esc(m.generatedAt.slice(0, 16).replace('T', ' '))} UTC</span><span id="age" class="age"></span></div>
<h1>Pipeline progress</h1>
<p class="lede">Modules and their progress, what runs now, what comes next, the state of each run and the flow the active track follows. Read from ${esc(m.boardsRel)}/ and ${esc(m.runsRel)}/.</p>
${problems}
${renderModules(m)}
${renderRunning(m)}
${renderPending(m)}
${renderStatus(m)}
${renderFlow(m)}
<p class="foot">This page is a projection. The markdown boards under ${esc(m.boardsRel)}/ are the truth, the run logs under ${esc(m.runsRel)}/ are the evidence; where this page disagrees with them, the page is the defect. An em-dash is a value no record holds: absent, not zero.</p>
</div>
<script>
/* The age of what you are looking at, counted from the render: a number that keeps climbing is how a dead watcher
   shows, where a fixed timestamp would pass for a quiet run. */
(function () {
  var rendered = ${Date.parse(m.generatedAt)};
  var el = document.getElementById('age');
  function tick() {
    var s = Math.max(0, Math.round((Date.now() - rendered) / 1000));
    el.textContent = s < 60 ? 'UPDATED ' + s + 'S AGO' : 'UPDATED ' + Math.round(s / 60) + 'M AGO';
    el.className = s > ${REFRESH_SECONDS * 3} ? 'age stale' : 'age';
  }
  tick();
  setInterval(tick, 1000);
})();
</script>
</body></html>
`;
}

/* ───────────────────────────────────────────── the command ───────────────────────────────────── */

/** The page's default path: `<paths.boards>/progress.html`. */
const pagePath = (root, settings = {}, out = null) => (out ? path.resolve(root, out) : path.join(path.resolve(root, settings.paths?.boards ?? 'tasks'), PAGE));

function report(opts) {
  const sources = gather(opts);
  const m = model(sources);
  return { html: renderPage(m), model: m, sources };
}

/** Write the page. Creates the boards folder when it is missing. Returns `{ file, model }`. */
function write({ root, settings = {}, out = null, now = Date.now(), orchRoot = null, env = process.env } = {}) {
  const file = pagePath(root, settings, out);
  const r = report({ root, settings, now, orchRoot, env });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, r.html, 'utf8');
  return { file, model: r.model };
}

/**
 * Is the page older than a source it reads? The newest mtime over the boards, the run folders' records and the
 * orchestrator state files is compared with the page's; a missing page is stale. The check is `stat` calls only.
 */
function stale({ root, settings = {}, out = null, orchRoot = null, env = process.env } = {}) {
  const file = pagePath(root, settings, out);
  const at = mtime(file);
  if (at === null) return { stale: true, file, reason: 'the page was never rendered' };
  const boardsDir = path.resolve(root, settings.paths?.boards ?? 'tasks');
  const runsDir = path.resolve(root, settings.paths?.runs ?? '.pipeline');
  const newer = [];
  for (const f of boardFiles(boardsDir)) {
    const key = f.replace(/\.md$/, '');
    if ((mtime(path.join(boardsDir, f)) ?? 0) > at) newer.push(`a board edit (${key})`);
    for (const rec of ['run.jsonl', 'handback.json', 'report-gate.json']) if ((mtime(path.join(runsDir, key, rec)) ?? 0) > at) newer.push(`${rec} (${key})`);
  }
  if ((mtime(path.join(boardsDir, '_gate-queue.md')) ?? 0) > at) newer.push('the gate queue');
  const orchRuns = path.join(orchRoot ? path.resolve(orchRoot) : orchRootOf(root, settings, env), 'runs');
  if (fs.existsSync(orchRuns)) {
    for (const id of fs.readdirSync(orchRuns)) if ((mtime(path.join(orchRuns, id, 'state.json')) ?? 0) > at) newer.push(`orchestrator run ${id}`);
  }
  return newer.length ? { stale: true, file, reason: `${newer[0]} landed after the last render` } : { stale: false, file };
}

module.exports = { PAGE, PHASES, TRACK_PHASES, TRACK_SEATS, REFRESH_SECONDS, gather, model, renderPage, renderFlowSvg, report, write, stale, pagePath, orchRootOf, phaseIdOf };
