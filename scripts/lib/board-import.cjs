'use strict';
/**
 * Import another tool's task file as a kit build board — the pure half of `scripts/board-import.mjs`.
 *
 * WHY. A team that runs another orchestrator (a ralph loop, a Spec Kit feature) has a task file in that tool's
 * shape. The kit's gates read one shape: the build board (templates/task-board.md). The importer writes that shape
 * from theirs so `check-ledgers`, `board-progress` and the ledger audit run over their work without the pipeline.
 *
 * THE RULE (the same one `orch digest` follows). Keep what the source STATES. Mark what the importer INFERS with
 * `⚠ CONFIRM`. List every source line that became no row under `## Unmapped` with its line number. Never guess in
 * silence: a cell the source does not give stays empty — in particular a DONE row whose source names no test keeps an
 * empty evidence cell, so the ledger gate reports it (LG-5). That report is the audit finding, not a defect of the
 * import.
 *
 * Formats:
 *   ralph     — `prd.json`: { userStories: [{ id, title, description, acceptanceCriteria[], priority, passes, notes }] }
 *               (https://github.com/snarktank/ralph, prd.json.example). One row per story, in file order:
 *               `T<n>` · Task = title · Cites = the story id · Status = passes ? DONE : PLANNED · evidence `—` ·
 *               Notes = acceptance criteria joined by `;`, then the story's notes.
 *   spec-kit  — `tasks.md`: `- [ ] T012 [P] [US1] Create model in src/models/a.py` (https://github.com/github/spec-kit,
 *               templates/tasks-template.md). One row per task line: id as stated · Task = the description ·
 *               Cites = the `[P]` and `[US<n>]` markers · Status = `[x]` ? DONE : PLANNED · evidence `—`.
 *   openspec  — a change folder `openspec/changes/<name>/` (https://github.com/Fission-AI/OpenSpec, docs/concepts.md),
 *               or its `tasks.md`: `## 1. Theme Infrastructure` then `- [ ] 1.1 Create ThemeContext …`. One row per
 *               task line, `T<n>` in file order · Cites = the task number as stated (`1.1`) · Status = `[x]` ? DONE :
 *               PLANNED · Notes = the section heading. `proposal.md`'s first heading names the change in the board header.
 *   bmad      — a BMAD v7 epic folder `epic-<slug>/` (https://github.com/bmad-code-org/BMAD-METHOD, tickets.py; the
 *               ticket-tree reference), or its `tickets/` folder: `tickets/tickets.toml` with `[[entry]]` tables (`id`,
 *               `type`, `title`, `description`, `verify`, `covers`) and the leaf files `tickets/story-<slug>.md`,
 *               `bug-*.md`, `spike-*.md` with frontmatter (`type`, `id`, `title`, `status`, `covers`). One row per
 *               entry or leaf file, `T<n>` in breakdown order then unlisted files · Cites = the ticket id and the
 *               requirement ids it covers (`REQ-12`, `E01-REQ-03`, `CAP-2`), as stated · Status from the leaf file's
 *               `status`: done → DONE, dropped → DROPPED, in-progress, blocked, in-review, built → IN-PROGRESS (BMAD
 *               stops at `built`; a person marks `done`), draft, ready-for-dev or none → PLANNED · Notes = the stated
 *               status, the `verify` text, the `context` paths. A TOML line or a frontmatter line the reader does not
 *               understand is unmapped, never guessed; `verify` is a plan, not a test, so evidence stays `—`.
 *
 * Pure over text; the .mjs does the I/O. A folder format gets `{ files: { '<name>': text } }` with the folder's files.
 */

const FORMATS = ['ralph', 'spec-kit', 'openspec', 'bmad'];
/** The formats whose source is a folder (the .mjs reads the files the format names). */
const FOLDER_FORMATS = { openspec: ['tasks.md', 'proposal.md'], bmad: ['tickets.toml', '*.md'] };
const CONFIRM = '⚠ CONFIRM';
const HEADER = '| # | Task | Cites | Status | Test-seed / evidence | Notes |';
const SEPARATOR = '|---|---|---|---|---|---|';

/** One table cell: no newlines, pipes escaped, never empty (an empty cell reads as a missing one). */
const cell = (text) => {
  const t = String(text ?? '').replace(/\r?\n+/g, ' ').replace(/\|/g, '\\|').trim();
  return t === '' ? '—' : t;
};

/**
 * @returns {{ rows: Array<{id, task, cites, status, evidence, notes}>, unmapped: Array<{line, text}>, errors: string[],
 *             inferred: string[] }}
 */
function readRalph(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { rows: [], unmapped: [], inferred: [], errors: [`prd.json is not valid JSON: ${e.message}`] };
  }
  const stories = raw && Array.isArray(raw.userStories) ? raw.userStories : null;
  if (!stories) return { rows: [], unmapped: [], inferred: [], errors: ['prd.json has no "userStories" array — not a ralph PRD'] };
  const rows = [];
  const unmapped = [];
  const inferred = ['row numbers T1… follow the file order of userStories (ralph has no row id of this shape)'];
  stories.forEach((s, i) => {
    if (!s || typeof s !== 'object') {
      unmapped.push({ line: i + 1, text: `userStories[${i}] is not an object` });
      return;
    }
    const done = s.passes === true;
    const criteria = Array.isArray(s.acceptanceCriteria) ? s.acceptanceCriteria.map((c) => String(c)).join('; ') : '';
    const notes = [criteria, s.notes ? `notes: ${s.notes}` : '', done ? `${CONFIRM} evidence: the source says passes=true and names no test` : ''].filter(Boolean).join(' · ');
    rows.push({
      id: `T${i + 1}`,
      task: s.title || s.description || `${CONFIRM} story ${i + 1} has no title`,
      cites: s.id || `${CONFIRM} no id`,
      status: done ? 'DONE' : 'PLANNED',
      evidence: '—',
      notes,
      stated: { id: s.id ?? null, passes: s.passes ?? null, priority: s.priority ?? null },
    });
  });
  return { rows, unmapped, inferred, errors: [] };
}

const TASK_LINE = /^\s*[-*]\s+\[( |x|X)\]\s+(T\d+)\b\s*(.*)$/;
const MARKER = /^\[(P|US\d+)\]\s*/;

function readSpecKit(text) {
  const rows = [];
  const unmapped = [];
  const inferred = [];
  const lines = String(text).split(/\r?\n/);
  let heading = null;
  lines.forEach((line, i) => {
    const n = i + 1;
    if (line.trim() === '') return;
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) {
      heading = h[1].trim();
      return;
    }
    const m = TASK_LINE.exec(line);
    if (!m) {
      unmapped.push({ line: n, text: line.trim() });
      return;
    }
    const [, box, id] = m;
    let rest = m[3].trim();
    const markers = [];
    let mk;
    while ((mk = MARKER.exec(rest))) {
      markers.push(`[${mk[1]}]`);
      rest = rest.slice(mk[0].length);
    }
    if (/\bTXXX\b/.test(id)) {
      unmapped.push({ line: n, text: line.trim() });
      return;
    }
    const hasPath = /[\w./-]+\.[A-Za-z]{1,8}\b|\b\w+\/\w+/.test(rest);
    const notes = [heading ? `under: ${heading}` : '', hasPath ? '' : `${CONFIRM} files: the line names no path`].filter(Boolean).join(' · ');
    if (!hasPath) inferred.push(`${id}: no file path on the line`);
    rows.push({
      id,
      task: rest || `${CONFIRM} task ${id} has no description`,
      cites: markers.join(' ') || '—',
      status: /x/i.test(box) ? 'DONE' : 'PLANNED',
      evidence: '—',
      notes,
      stated: { id, checked: /x/i.test(box) },
    });
  });
  if (rows.length === 0) return { rows, unmapped, inferred, errors: ['no task line of the shape "- [ ] T001 …" found — not a Spec Kit tasks.md'] };
  return { rows, unmapped, inferred, errors: [] };
}

const OPENSPEC_TASK = /^\s*[-*]\s+\[( |x|X)\]\s+(\d+(?:\.\d+)*)\.?\s+(.*)$/;

/** The first `# ` heading of a Markdown text, or null. */
function firstHeading(text) {
  const m = /^#\s+(.+)$/m.exec(String(text || ''));
  return m ? m[1].trim() : null;
}

function readOpenSpec({ files = {} } = {}) {
  const rows = [];
  const unmapped = [];
  const inferred = [];
  const text = files['tasks.md'];
  if (typeof text !== 'string') return { rows, unmapped, inferred, errors: ['no tasks.md in the change folder — not an OpenSpec change'] };
  const change = firstHeading(files['proposal.md']);
  let heading = null;
  String(text).split(/\r?\n/).forEach((line, i) => {
    const n = i + 1;
    if (line.trim() === '') return;
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) {
      heading = h[1].trim();
      return;
    }
    const m = OPENSPEC_TASK.exec(line);
    if (!m) {
      unmapped.push({ line: n, text: line.trim() });
      return;
    }
    const [, box, number, task] = m;
    rows.push({
      id: `T${rows.length + 1}`,
      task: task.trim() || `${CONFIRM} task ${number} has no description`,
      cites: number,
      status: /x/i.test(box) ? 'DONE' : 'PLANNED',
      evidence: '—',
      notes: [heading ? `under: ${heading}` : '', change ? `change: ${change}` : ''].filter(Boolean).join(' · '),
      stated: { number, checked: /x/i.test(box) },
    });
  });
  if (rows.length === 0) return { rows, unmapped, inferred, errors: ['no task line of the shape "- [ ] 1.1 …" found — not an OpenSpec tasks.md'] };
  inferred.push('row numbers T1… follow the file order of tasks.md (OpenSpec numbers tasks per section, 1.1, 1.2 …)');
  return { rows, unmapped, inferred, errors: [] };
}

/**
 * The TOML subset a BMAD breakdown uses: `[[table]]` headers, `key = value` with a string, whole number, boolean,
 * array of those (one line or several), or an inline table `{ … }` (kept as text). Anything else is an unmapped
 * line. Returns `{ root, tables: [{ name, fields, line }], unmapped: [{ line, text }] }`; `root` holds the keys
 * before the first table (`next_id`).
 */
function readToml(text) {
  const tables = [];
  const unmapped = [];
  const root = {};
  let cur = null;
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.replace(/^\s+/, '');
    if (line === '' || line.startsWith('#')) continue;
    const header = /^\[\[([A-Za-z0-9_.-]+)\]\]\s*(?:#.*)?$/.exec(line);
    if (header) {
      cur = { name: header[1], fields: {}, line: i + 1 };
      tables.push(cur);
      continue;
    }
    const kv = /^([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(line);
    if (!kv) {
      unmapped.push({ line: i + 1, text: raw.trim() });
      continue;
    }
    let value = kv[2];
    let last = i;
    // A multi-line array: gather lines until the brackets balance.
    if (value.startsWith('[')) {
      let depth = 0;
      let joined = '';
      for (let j = i; j < lines.length; j++) {
        const piece = j === i ? value : lines[j];
        joined += (j === i ? '' : ' ') + piece.replace(/#.*$/, '');
        for (const ch of piece.replace(/"[^"]*"/g, '')) {
          if (ch === '[') depth++;
          else if (ch === ']') depth--;
        }
        last = j;
        if (depth <= 0) break;
      }
      value = joined.trim();
      i = last;
    }
    const parsed = tomlValue(value);
    if (parsed === undefined) {
      unmapped.push({ line: i + 1, text: raw.trim() });
      continue;
    }
    (cur === null ? root : cur.fields)[kv[1]] = parsed;
  }
  return { root, tables, unmapped };
}

/** One TOML value of the subset, or undefined when it is not understood. */
function tomlValue(text) {
  const v = String(text).replace(/\s+#.*$/, '').trim();
  if (/^"(?:[^"\\]|\\.)*"$/.test(v)) return v.slice(1, -1).replace(/\\(["\\nt])/g, (m, c) => ({ '"': '"', '\\': '\\', n: '\n', t: '\t' }[c]));
  if (/^'[^']*'$/.test(v)) return v.slice(1, -1);
  if (/^-?\d+$/.test(v)) return Number(v);
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v.startsWith('{') && v.endsWith('}')) return { inline: v };
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (inner === '') return [];
    const items = [];
    let depth = 0;
    let quote = null;
    let start = 0;
    for (let k = 0; k <= inner.length; k++) {
      const ch = inner[k];
      if (quote) {
        if (ch === quote && inner[k - 1] !== '\\') quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') depth--;
      else if ((ch === ',' && depth === 0) || k === inner.length) {
        const item = inner.slice(start, k).trim();
        start = k + 1;
        if (item === '') continue;
        const parsed = tomlValue(item);
        if (parsed === undefined) return undefined;
        items.push(parsed);
      }
    }
    return items;
  }
  return undefined;
}

/**
 * The frontmatter subset a BMAD leaf file uses: `key: value` with a scalar or a one-line list `[a, b]`, and a block
 * list (`key:` then `- item` lines). Returns `{ fields, unmapped: [{ line, text }] }`; null when the text has none.
 */
function readFrontmatter(text) {
  const lines = String(text).split(/\r?\n/);
  if (lines[0] === undefined || lines[0].trim() !== '---') return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end === -1) return null;
  const fields = {};
  const unmapped = [];
  let listKey = null;
  for (let i = 1; i < end; i++) {
    const raw = lines[i];
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue;
    const item = /^\s+-\s+(.*)$/.exec(raw);
    if (item && listKey) {
      fields[listKey].push(yamlScalar(item[1]));
      continue;
    }
    const kv = /^([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/.exec(raw);
    if (!kv) {
      unmapped.push({ line: i + 1, text: raw.trim() });
      listKey = null;
      continue;
    }
    const [, key, value] = kv;
    if (value === '') {
      fields[key] = [];
      listKey = key;
      continue;
    }
    listKey = null;
    if (value.startsWith('[')) {
      // A flow list: `[REQ-12, E01-REQ-03]`, items bare or quoted, no nesting.
      const inner = value.replace(/\s+#.*$/, '').trim();
      if (!inner.endsWith(']') || /[\[\]{}]/.test(inner.slice(1, -1))) {
        unmapped.push({ line: i + 1, text: raw.trim() });
        continue;
      }
      fields[key] = inner.slice(1, -1).split(',').map((x) => x.trim()).filter(Boolean).map(yamlScalar);
    } else fields[key] = yamlScalar(value);
  }
  return { fields, unmapped, end };
}

const yamlScalar = (v) => {
  const t = String(v).replace(/\s+#.*$/, '').trim();
  if (/^"(?:[^"\\]|\\.)*"$/.test(t) || /^'[^']*'$/.test(t)) return t.slice(1, -1);
  if (/^-?\d+$/.test(t)) return Number(t);
  if (t === 'true') return true;
  if (t === 'false') return false;
  return t;
};

const BMAD_LEAF_TYPES = ['story', 'spike', 'bug'];
const BMAD_STATUS = {
  '': 'PLANNED',
  draft: 'PLANNED',
  'ready-for-dev': 'PLANNED',
  'in-progress': 'IN-PROGRESS',
  blocked: 'IN-PROGRESS',
  'in-review': 'IN-PROGRESS',
  built: 'IN-PROGRESS',
  done: 'DONE',
  dropped: 'DROPPED',
};
const list = (v) => (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? x.inline : String(x))) : []);

function readBmad({ files = {} } = {}) {
  const rows = [];
  const unmapped = [];
  const inferred = [];
  const names = Object.keys(files).sort();
  const toml = files['tickets.toml'];
  const leaves = names.filter((n) => /^(story|spike|bug)-.+\.md$/.test(n));
  if (typeof toml !== 'string' && leaves.length === 0) {
    return { rows, unmapped, inferred, errors: ['no tickets.toml and no story-*.md, bug-*.md or spike-*.md leaf file — not a BMAD epic or tickets folder'] };
  }
  const byId = new Map();
  const place = (r) => {
    rows.push(r);
    if (r.ticket !== null) byId.set(String(r.ticket), r);
  };
  if (typeof toml === 'string') {
    const parsed = readToml(toml);
    for (const u of parsed.unmapped) unmapped.push({ line: u.line, text: `tickets.toml: ${u.text}` });
    for (const t of parsed.tables) {
      if (t.name !== 'entry') {
        unmapped.push({ line: t.line, text: `tickets.toml: [[${t.name}]] — only [[entry]] tables of an epic are read` });
        continue;
      }
      const f = t.fields;
      const type = typeof f.type === 'string' ? f.type : '';
      if (!BMAD_LEAF_TYPES.includes(type)) {
        unmapped.push({ line: t.line, text: `tickets.toml: entry ${f.id ?? '?'} has type ${JSON.stringify(f.type ?? null)} — not story, spike or bug` });
        continue;
      }
      const ticket = f.id === undefined || f.id === null ? null : String(f.id);
      place({
        ticket,
        type,
        title: typeof f.title === 'string' ? f.title : '',
        description: typeof f.description === 'string' ? f.description : '',
        verify: typeof f.verify === 'string' ? f.verify : '',
        covers: list(f.covers),
        context: list(f.context),
        status: '',
        file: null,
        from: 'tickets.toml',
      });
    }
  }
  for (const name of leaves) {
    const fm = readFrontmatter(files[name]);
    if (fm === null) {
      unmapped.push({ line: 1, text: `${name}: no frontmatter` });
      continue;
    }
    for (const u of fm.unmapped) unmapped.push({ line: u.line, text: `${name}: ${u.text}` });
    const f = fm.fields;
    const type = typeof f.type === 'string' ? f.type : '';
    if (!BMAD_LEAF_TYPES.includes(type)) {
      const why = f.ticket !== undefined ? `a plan for ticket ${f.ticket}, not a ticket` : `type ${JSON.stringify(f.type ?? null)} is not story, spike or bug`;
      unmapped.push({ line: 1, text: `${name}: ${why}` });
      continue;
    }
    const ticket = f.id === undefined || f.id === null ? null : String(f.id);
    const status = typeof f.status === 'string' ? f.status : '';
    const row = ticket !== null && byId.has(ticket) ? byId.get(ticket) : null;
    if (row) {
      row.file = name;
      row.status = status;
      if (typeof f.title === 'string' && f.title) row.title = f.title;
      if (Array.isArray(f.covers)) row.covers = list(f.covers);
      if (Array.isArray(f.context)) row.context = list(f.context);
    } else {
      if (ticket === null) inferred.push(`${name}: no id in its frontmatter; the file stands alone, unjoined to a tickets.toml entry`);
      else if (typeof toml === 'string') inferred.push(`${name}: id ${ticket} is in no tickets.toml entry; the file is listed after the breakdown`);
      place({
        ticket,
        type,
        title: typeof f.title === 'string' ? f.title : '',
        description: '',
        verify: '',
        covers: list(f.covers),
        context: list(f.context),
        status,
        file: name,
        from: name,
      });
    }
    if (status && BMAD_STATUS[status] === undefined) inferred.push(`${name}: status ${JSON.stringify(status)} is not a BMAD status; the row reads PLANNED`);
  }
  const out = rows.map((r, i) => {
    const board = BMAD_STATUS[r.status] ?? 'PLANNED';
    const cites = [r.ticket !== null ? `${r.type} ${r.ticket}` : `${CONFIRM} ${r.type} without id`, ...r.covers].join(' · ');
    const notes = [
      r.status ? `status: ${r.status}` : `${CONFIRM} status: no leaf file, planned by the breakdown`,
      ['in-progress', 'blocked', 'in-review', 'built'].includes(r.status) ? `${CONFIRM} BMAD stops at built; a person marks done` : '',
      r.description ? r.description : '',
      r.verify ? `verify: ${r.verify}` : '',
      r.context.length ? `context: ${r.context.join(', ')}` : '',
      r.file ? `file: ${r.file}` : '',
      board === 'DONE' ? `${CONFIRM} evidence: the source says done and names no test` : '',
    ].filter(Boolean).join(' · ');
    return {
      id: `T${i + 1}`,
      task: r.title || r.description || `${CONFIRM} ${r.type} ${r.ticket ?? i + 1} has no title`,
      cites,
      status: board,
      evidence: '—',
      notes,
      stated: { id: r.ticket, type: r.type, status: r.status || null, covers: r.covers, file: r.file },
    };
  });
  if (out.length === 0) return { rows: out, unmapped, inferred, errors: ['no [[entry]] table and no story, spike or bug leaf file read — not a BMAD epic'] };
  inferred.unshift('row numbers T1… follow tickets.toml order, then leaf files the breakdown does not list; the ticket id is in Cites');
  return { rows: out, unmapped, inferred, errors: [] };
}

function read(format, source) {
  if (format === 'ralph') return readRalph(source);
  if (format === 'spec-kit') return readSpecKit(source);
  if (format === 'openspec') return readOpenSpec(source);
  if (format === 'bmad') return readBmad(source);
  return { rows: [], unmapped: [], inferred: [], errors: [`unknown format "${format}" — one of ${FORMATS.join(', ')}`] };
}

/** The board text. `key` is the board's module key (the output file's base name); `source` the path shown in the header. */
function render({ key, format, source, date }, result) {
  const out = [];
  out.push(`# ${key} — build board`);
  out.push('');
  out.push(`_Started: ${date} ${CONFIRM} (import date, not the run's) · Track: **IMPORTED** · Brief: imported from ${format} ${source} · Plan: — · State: —_`);
  out.push('');
  out.push('<!-- progress:auto start -->');
  out.push('(computed by the board-progress script — never hand-edited)');
  out.push('<!-- progress:auto end -->');
  out.push('');
  out.push(`## P0 — Imported from ${format}`);
  out.push('');
  out.push(HEADER);
  out.push(SEPARATOR);
  for (const r of result.rows) out.push(`| ${cell(r.id)} | ${cell(r.task)} | ${cell(r.cites)} | ${cell(r.status)} | ${cell(r.evidence)} | ${cell(r.notes)} |`);
  out.push('');
  out.push('## Inferred');
  out.push('');
  if (result.inferred.length === 0) out.push('- none: every cell above is as the source states it');
  for (const i of result.inferred) out.push(`- ${CONFIRM} ${i}`);
  out.push('');
  out.push('## Unmapped');
  out.push('');
  if (result.unmapped.length === 0) out.push('- none: every source line became a row');
  for (const u of result.unmapped) out.push(`- line ${u.line}: ${u.text.replace(/\r?\n/g, ' ')}`);
  out.push('');
  return out.join('\n');
}

/** The one-line summary the command prints. */
function summary(result) {
  const done = result.rows.filter((r) => r.status === 'DONE');
  const noEvidence = done.filter((r) => r.evidence === '—');
  return `${result.rows.length} row(s) · ${done.length} DONE · ${noEvidence.length} DONE with no test named (check-ledgers reports each under LG-5) · ${result.unmapped.length} unmapped line(s) · ${result.inferred.length} inferred`;
}

module.exports = { FORMATS, FOLDER_FORMATS, CONFIRM, HEADER, read, readRalph, readSpecKit, readOpenSpec, readBmad, readToml, readFrontmatter, render, summary };
