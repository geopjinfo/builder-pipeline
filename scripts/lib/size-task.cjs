'use strict';
/**
 * size-task — the size of a task before its diff exists (specs/pipeline-smart.spec.md REQ-2051, D175).
 *
 * WHY. `track-check` measures a diff after the builder returns. By then the session has read the whole pipeline skill
 * (95 percent of the prefix, `prefix-check`) and the planner may have run. The benchmarks priced that prefix at a
 * fixed 0.3 to 0.5 USD per run on the cheap task kinds. The smart install (`unpack --smart`, REQ-2054) loads one short
 * router skill, and the router needs an answer before the first dispatch: which track does the BRIEF support, so that
 * it loads one track playbook and nothing else. This library reads the brief and answers.
 *
 * THE READING, in order. (1) A `Track:` or `Size hint:` line that names a track word wins (the brief raises the
 * track, D147), unless the run is unattended (`Human: none`) and the brief carries its own evidence (a finding list, a
 * named file or module, a signal or an addition): then the hint is set aside and the evidence is read (REQ-2062,
 * D197: in fifth-01 the orchestrator wrote `Size hint: full` into 14 of 50 briefs itself, and the sizer obeyed). (2) A phrase for a new bounded context is FULL. (3) A new dependency, a new permission key or a named
 * protected path is ADDITIVE: no small track admits them. (4) A verified finding list is FIX (REQ-2056, D184): two or
 * more enumerated findings, incidents, defects or parts, each with its expected behaviour or a reproduction; the list
 * is the plan, so no planner runs. (5) The modules the brief touches, from two sources: the files it names, classified
 * as track-check classifies a diff, and the module directories of the repository whose names the brief uses (REQ-2056,
 * D185: the fourth benchmark bed named 3 to 6 modules by name and almost no path, and the sizer read SMALL on 8 of 10
 * briefs). Two modules is ADDITIVE; then the files and additions against the SMALL limit (and the MEDIUM limit with
 * `medium`). (6) With nothing named, the answer is SMALL: the size is a floor, the measured diff escalates it
 * (REQ-2003), and nothing de-escalates.
 *
 * The answer carries `load`: the playbook the router reads for that size (`references/track-small.md`,
 * `references/track-medium.md`, `references/track-fix.md`, `references/track-additive.md` (REQ-2063), or the full playbook). Exit codes follow track-check: SOLO
 * and SMALL 0, MEDIUM 3, FIX 4, everything that loads the full playbook 1, a bad argument 2.
 *
 * A free check: it reads no PIPELINE_PROFILE.md feature and has no off state. The orchestrator, which reads §16
 * anyway, passes `--medium` and `--solo` only when those features are on (as for track-check, D145). Pure over the
 * brief text; the CLI reads the file.
 */
const fs = require('node:fs');
const path = require('node:path');
const trackCheck = require('./track-check.cjs');

const TRACKS = ['SOLO', 'SMALL', 'MEDIUM', 'FIX', 'ADDITIVE', 'FULL', 'PLATFORM', 'RULINGS'];
/** The playbook each answer loads. The full playbook sits beside the router skill on a smart install. */
const FULL_PLAYBOOK = 'full-pipeline.md';
const LOAD = { SOLO: 'references/track-small.md', SMALL: 'references/track-small.md', MEDIUM: 'references/track-medium.md', FIX: 'references/track-fix.md', ADDITIVE: 'references/track-additive.md' };
/** Exit codes: SOLO and SMALL 0, MEDIUM 3, FIX 4 (its own playbook, REQ-2056), everything that loads the full playbook 1. */
const EXIT = { SOLO: 0, SMALL: 0, MEDIUM: 3, FIX: 4 };

const HINT_LINE = /^[\s>*_-]*(?:\*\*)?\s*(track|size hint)\s*:?\s*(?:\*\*)?\s*:?\s*(.*)$/im;
const HUMAN_LINE = /^[\s>*_-]*(?:\*\*)?\s*human\s*:?\s*(?:\*\*)?\s*:?\s*`?(none|available)\b/im;
/** A path-shaped token: at least one folder and an extension. `src/report/a.ts`, `./lib/x.py`; never a URL. */
const PATH_TOKEN = /(?<![\w/:.-])(?:\.\/)?((?:[\w.-]+\/)+[\w.-]+\.[a-z0-9]{1,8})(?![\w/])/gi;
const NEGATED = /\b(?:no|without(?: a| any)?|not a|never a)\s+new\b[^.;\n]*/gi;
const FULL_PHRASES = [/\bnew bounded context\b/i, /\bnew module\b/i, /\bfeature cluster\b/i];
const DEPENDENCY_PHRASES = [/\bnew (?:dependency|package|library)\b/i, /\bnpm (?:install|i) \S/i, /\badd(?:s|ing)? (?:a |the )?(?:dependency|package|library)\b/i, /\b(?:pip|cargo|go get|gem) (?:install|add)\b/i];
const PERMISSION_PHRASES = [/\bpermission key\b/i, /\bnew (?:permission|role|grant)\b/i];
/** One addition each: a migration or a table, and a public operation. The MEDIUM rule admits one. */
const ADDITIONS = [
  // "add a migration" counts; "the migrations table" and "the migration guide" do not (a mention is not an addition)
  { kind: 'migration', re: /\bnew (?:migration|table|column|schema)\b|\b(?:add|write|create)(?:s|ing)? (?:a |the |one )?migration\b|\bschema change\b/i },
  { kind: 'operation', re: /\bnew (?:public )?(?:route|endpoint|operation|command|handler|query parameter|report kind|api)\b|\bpublic operation\b/i },
];
/**
 * An enumerated finding opens a line: `**Finding 1:`, `### Incident 2`, `Part 3 —`, or a numbered bold item `1. **…**`.
 * A labelled item (finding, incident, defect, …) is a finding when the brief carries one verified phrase anywhere; a
 * numbered bold item (acceptance criteria and step lists look the same) only when its own block carries one.
 */
const FINDING_ITEM = /^[\s>*_#-]*(?:\*\*)?(?:finding|incident|defect|issue|problem|gap|bug|report|part|item|case)\s+\d+\b|^\s*\d+[.)]\s*\*\*/gim;
const LABELLED_ITEM = /^[\s>*_#-]*(?:\*\*)?(?:finding|incident|defect|issue|problem|gap|bug|report|part|item|case)\s+\d+\b/i;
/** The phrases that make a finding verified: the expected behaviour is stated, or the finding was reproduced. */
const VERIFIED_PHRASES = [/\bexpected(?: behaviou?r| result| output)?\s*:/i, /\bexpected behaviou?r\b/i, /\breproduced\b/i, /\breal run\b/i, /\b[a-z]+ expects\b/i, /\bshould (?:be|return|read|reject|accept|fail|keep|stay|hold)\b/i];
/** The folders whose children are the modules: `src/modules/accounts`, `packages/billing`. `src/lib/<x>` is a layer. */
const MODULE_FOLDERS = new Set(['modules', 'packages', 'apps', 'services', 'features', 'domains']);
const URL = /https?:\/\/\S+/g;
/** Folders under a source root that are not modules. */
const NOT_MODULE = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'test', 'tests', '__tests__', 'spec', 'fixtures', 'migrations', 'migration', 'types', 'typings', 'generated', 'vendor', 'public', 'static', 'assets', 'bin', 'scripts', 'docs', 'doc']);
/** Module names too generic to count from a plain word: they name a layer, not a bounded context. */
const GENERIC_MODULE = new Set(['core', 'shared', 'common', 'lib', 'utils', 'util', 'helpers', 'types', 'config', 'index', 'main', 'app', 'src', 'api', 'cli', 'client', 'server', 'web', 'ui', 'db', 'data', 'domain', 'infra', 'internal', 'pkg', 'modules', 'services', 'ops', 'jobs', 'events', 'report', 'reports', 'docs']);

/** The value after `Track:` or `Size hint:`, or null. */
function hintOf(text) {
  const m = HINT_LINE.exec(text);
  return m ? { line: m[1].toLowerCase(), value: m[2].trim() } : null;
}

/** The first track word in a hint value, or null. `SMALL`, `small track`, `→ ADDITIVE`. */
function trackWord(value) {
  if (!value) return null;
  const words = value.toUpperCase().match(/\b[A-Z]+\b/g) || [];
  return words.find((w) => TRACKS.includes(w)) || null;
}

/** The paths the text names, de-duplicated and normalised. */
function namedPaths(text) {
  const out = new Set();
  for (const m of text.matchAll(PATH_TOKEN)) out.add(m[1].replace(/^\.\//, ''));
  return [...out].sort();
}

const under = (p, roots) => roots.some((r) => p === r || p.startsWith(`${r.replace(/\/+$/, '')}/`));

/**
 * The module directories of a repository: the folders under each source root (`src/report`, `packages/billing`), and
 * under a root's `modules`-like child (`src/modules/accounts`), by name. Read once per call, never written.
 * @param {string|null} repo  the repository root; null or an unreadable folder gives []
 */
function repoModules(repo, src = trackCheck.DEFAULT_SRC) {
  if (!repo) return [];
  const out = new Set();
  const list = (dir) => {
    try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.') && !NOT_MODULE.has(e.name)).map((e) => e.name); } catch { return []; }
  };
  for (const root of src) {
    const dir = path.join(repo, root);
    for (const name of list(dir)) {
      // src/modules/<name>: a folder of modules inside a root is not a module; its children are the modules
      if (MODULE_FOLDERS.has(name)) for (const inner of list(path.join(dir, name))) out.add(inner);
      else if (!src.includes(name)) out.add(name); // src/lib, src/app: a layer inside a root, not a module
    }
  }
  return [...out].sort();
}

/**
 * The forms a module name takes in prose: `recurring-rules` → recurring rules, recurring_rules; with `number`, also
 * the other number (recurring rule). `statuses` → status, `categories` → category; `status`, `news` and `series`
 * stay as they are; a derived form under four letters is dropped (`bus` → `bu` would match nothing useful).
 */
function nameForms(name, { number = true } = {}) {
  const words = name.split(/[-_]/).filter(Boolean);
  const bases = new Set([words.join(' ')]);
  const last = words[words.length - 1];
  if (number) {
    let other = null;
    if (/ies$/.test(last)) other = last.replace(/ies$/, 'y');
    else if (/(?:[sxz]|ch|sh)es$/.test(last)) other = last.replace(/es$/, '');
    else if (/(?:us|ss|is|ews|ies)$/.test(last)) other = null;
    else if (/s$/.test(last)) other = last.replace(/s$/, '');
    else other = `${last}s`;
    if (other && other.length >= 4) bases.add([...words.slice(0, -1), other].join(' '));
  }
  return [...bases].map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[ _-]'));
}

/**
 * The repository modules the brief uses by name. A module counts from one **directory mention**: a path segment
 * (`src/modules/accounts/service.ts`, `accounts/service.ts`, a route `/webhooks/:id`) or a whole backtick span
 * (`` `accounts` ``), in either number. A plain word counts from **two mentions** of the name as it is on disk
 * (`payments … payments`; a sentence-final `payments.` is prose, not a path). A layer name in GENERIC_MODULE counts
 * from a path segment only: `cli`, `report` and `core` are English words and `src/report/cli.ts` names `report`, not
 * `cli`. URLs are stripped first. Returns the names found, sorted, with how each was found.
 */
function mentionedModules(text, modules) {
  const body = String(text || '').replace(URL, ' ');
  const found = [];
  for (const name of modules) {
    const alt = nameForms(name).join('|');
    // a segment: `name/`, or `/name` closed by a quote, a space or the end; the segment after a dot is a file
    const segment = new RegExp(`(?:^|[\\s\`'"(])(?:${alt})/|/(?:${alt})(?=[/\`'"\\s)]|$)`, 'im');
    const span = new RegExp(`\`(?:${alt})\``, 'i');
    if (segment.test(body)) { found.push({ name, by: 'path' }); continue; }
    if (GENERIC_MODULE.has(name)) continue;
    if (span.test(body)) { found.push({ name, by: 'path' }); continue; }
    const words = body.match(new RegExp(`\\b(?:${nameForms(name, { number: false }).join('|')})\\b`, 'gi')) || [];
    if (words.length >= 2) found.push({ name, by: 'word' });
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The enumerated findings of a brief: the count of items that read as verified, and whether they make a list (two or
 * more). A labelled item counts when the brief carries a verified phrase anywhere; a numbered bold item only when the
 * text from it to the next item does.
 */
function findingsOf(text) {
  const body = String(text || '');
  const starts = [...body.matchAll(FINDING_ITEM)].map((m) => m.index);
  const anywhere = VERIFIED_PHRASES.some((re) => re.test(body));
  let items = 0;
  starts.forEach((at, i) => {
    const block = body.slice(at, i + 1 < starts.length ? starts[i + 1] : body.length);
    const labelled = LABELLED_ITEM.test(block.split('\n')[0]);
    const own = VERIFIED_PHRASES.some((re) => re.test(block));
    if (own || (labelled && anywhere)) items += 1;
  });
  return { items, verified: items > 0, list: items >= 2 };
}

/** The words that make a sentence a sweep: it names a set, and the test must enumerate the set (REQ-2068). */
const SWEEP_WORD = /\b(?:every|all|any|no|none|never|nothing)\b/i;
/** A sentence end: a period, question or exclamation mark followed by a space or the end, or a line break. */
const SENTENCE_END = /(?<=(?<!\be\.g|\bi\.e|\betc)[.!?])\s+|\n{2,}/;

/**
 * The expected-behaviour sentences of a brief's finding blocks (REQ-2068, D206): for each enumerated finding, the
 * sentences that carry a verified phrase (`Expected:`, `should return`, `reproduced` …) or a sweep word. The walk the
 * orchestrator does at hand-back probes one item each. A finding block without such a sentence yields nothing.
 * @returns {{ finding: number, text: string, sweep: boolean }[]}
 */
function expectedSentences(text) {
  const body = String(text || '');
  const starts = [...body.matchAll(FINDING_ITEM)].map((m) => m.index);
  const anywhere = VERIFIED_PHRASES.some((re) => re.test(body));
  const out = [];
  let n = 0;
  starts.forEach((at, i) => {
    const block = body.slice(at, i + 1 < starts.length ? starts[i + 1] : body.length);
    const labelled = LABELLED_ITEM.test(block.split('\n')[0]);
    const own = VERIFIED_PHRASES.some((re) => re.test(block));
    if (!(own || (labelled && anywhere))) return;
    n += 1;
    // the brief's own number when the first line carries one, else the count of verified findings
    const numbered = /\d+/.exec(block.split('\n')[0]);
    const finding = numbered ? Number(numbered[0]) : n;
    // the first line is the finding's title: drop its label, strip bold marks, join the wrapped lines of a paragraph
    const flat = block.replace(/^[\s>*_#-]*(?:\*\*)?[^*\n]*?\d+\s*[:.)—-]?\s*(?:\*\*)?/, '').replace(/\*\*/g, '').replace(/(?<!\n)\n(?!\n)/g, ' ');
    const sentences = flat.split(SENTENCE_END).map((x) => x.replace(/^[\s*_>-]+|[\s*_]+$/g, '')).filter(Boolean);
    for (const sentence of sentences) {
      const verified = VERIFIED_PHRASES.some((re) => re.test(sentence));
      const sweep = SWEEP_WORD.test(sentence);
      if (!verified && !sweep) continue;
      out.push({ finding, text: sentence.replace(/^expected(?: behaviou?r| result| output)?\s*:\s*/i, 'expected: '), sweep });
    }
  });
  return out;
}

/**
 * The reading of one brief.
 * @param {string} text  the brief
 * @param {{ maxFiles?: number, medium?: number|null, solo?: number|null, src?: string[], protected?: string[] }} o
 * @returns {{ ok: true, track, reason, load, exit, hint, human, files, modules, additions, signals, named }}
 */
function size(text, { maxFiles = trackCheck.DEFAULT_MAX_FILES, medium = null, solo = null, src = trackCheck.DEFAULT_SRC, protected: protectedPaths = [], repo = null } = {}) {
  const body = String(text || '');
  // "no new route", "without a new dependency": a denial names the thing to say it is absent; it is not a signal.
  const positive = body.replace(NEGATED, ' ');
  const hint = hintOf(body);
  const humanMatch = HUMAN_LINE.exec(body);
  const human = humanMatch ? humanMatch[1].toLowerCase() : 'available';
  const named = namedPaths(body);
  const files = named.filter((p) => trackCheck.kindOf(p) === 'source');
  const other = named.filter((p) => trackCheck.kindOf(p) !== 'source');
  const pathModules = [...new Set(files.map((f) => trackCheck.moduleOf(f, src)))];
  const repoNamed = mentionedModules(body, repoModules(repo, src).filter((m) => !pathModules.includes(m)));
  const modules = [...new Set([...pathModules, ...repoNamed.map((m) => m.name)])].sort();
  const findings = findingsOf(body);
  const additions = ADDITIONS.filter((a) => a.re.test(positive)).map((a) => a.kind);
  const signals = [];
  if (FULL_PHRASES.some((re) => re.test(positive))) signals.push('new bounded context');
  if (DEPENDENCY_PHRASES.some((re) => re.test(positive))) signals.push('new dependency');
  if (PERMISSION_PHRASES.some((re) => re.test(positive))) signals.push('new permission key');
  const guarded = named.filter((p) => under(p, protectedPaths.map((x) => String(x).replace(/\\/g, '/').replace(/^\.\//, ''))));
  if (guarded.length) signals.push(`protected path ${guarded.join(', ')}`);

  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const where = modules.length ? ` in ${modules.join(', ')}` : '';
  const counted = files.length ? `${plural(files.length, 'source file')} named${where}` : `no source file named${modules.length ? `; touches ${modules.join(', ')}` : ''}`;
  const words = body.split(/\s+/).filter(Boolean).length;
  // An unattended run has no human to assert a size, so a hint there is the orchestrator's own guess: evidence wins.
  const evidence = findings.list || files.length > 0 || modules.length > 0 || signals.length > 0 || additions.length > 0;
  const word = trackWord(hint && hint.value);
  const setAside = Boolean(word) && human === 'none' && evidence;
  const finish = (track, reason) => ({ ok: true, track, reason: setAside ? `${reason}; the ${hint.line === 'track' ? 'Track:' : 'Size hint:'} line says ${word}, set aside: Human: none and the brief carries its own evidence` : reason, trackLine: `Track: ${track} — ${setAside ? `${reason}; hint ${word} set aside` : reason}`, load: LOAD[track] || FULL_PLAYBOOK, exit: EXIT[track] ?? 1, hint: hint ? hint.value : null, hintSetAside: setAside, human, words, files, modules, additions, signals, findings: findings.items, sentences: expectedSentences(body), named: { source: files, other, modules: repoNamed.map((m) => m.name) } });

  // (1) the brief names the track
  if (word && !setAside) {
    const by = `the brief's ${hint.line === 'track' ? 'Track:' : 'Size hint:'} line`;
    if (word === 'MEDIUM' && !medium) return finish('ADDITIVE', `${by} says MEDIUM and features.mediumTrack is off: the MEDIUM row is not offered`);
    if (word === 'SOLO' && !solo && files.length) return finish('SMALL', `${by} says SOLO and features.soloTrack is off: a production-source change never goes SOLO (rule 1)`);
    return finish(word, `${by} says ${word}`);
  }
  // (2) a new bounded context is FULL (D147)
  if (signals.includes('new bounded context')) return finish('FULL', 'the brief names a new bounded context');
  // (3) what no small track admits
  const hard = signals.filter((s) => s !== 'new bounded context');
  if (hard.length) return finish('ADDITIVE', `${hard.join('; ')}: no small track admits it`);
  // (4) a verified finding list is the plan: FIX, no planner (D184)
  if (findings.list) return finish('FIX', `${plural(findings.items, 'enumerated finding')}, each with its expected behaviour or a reproduction: the list is the plan, no planner${modules.length ? `; touches ${modules.join(', ')}` : ''}`);
  // (5) the named files, the modules named from the repository, and the additions against the limits
  const limit = medium || maxFiles;
  if (modules.length > 1) return finish('ADDITIVE', `${plural(modules.length, 'module')} named (${modules.join(', ')}), limit 1`);
  if (files.length > limit) return finish('ADDITIVE', `${counted}, limit ${limit}`);
  if (additions.length > 1) return finish('ADDITIVE', `${plural(additions.length, 'addition')} named (${additions.join(', ')}), limit 1`);
  const pastSmall = files.length > maxFiles || additions.length === 1;
  if (pastSmall) {
    if (medium) return finish('MEDIUM', `${counted}${additions.length ? `, one addition (${additions[0]})` : ''}, limit ${medium}`);
    return finish('ADDITIVE', additions.length ? `one addition (${additions[0]}) and features.mediumTrack is off` : `${counted}, limit ${maxFiles}`);
  }
  if (!files.length && other.length && other.every((p) => ['doc', 'test', 'artefact'].includes(trackCheck.kindOf(p)))) {
    return finish('SOLO', `only ${plural(other.length, 'doc, test or ledger file')} named, no production source`);
  }
  if (solo && files.length > 0 && files.length <= solo) return finish('SOLO', `${counted}, no addition, no dependency; features.soloTrack admits at most ${solo}`);
  // (6) the floor
  const tail = files.length ? ', no addition, no dependency' : ': the size is a floor; track-check measures the diff after the builder returns';
  return finish('SMALL', `${counted}${tail}`);
}

/** The two lines to print: the answer and the playbook to load. */
const render = (r) => [`SIZE: ${r.track} — ${r.reason}`, `load: ${r.load}`];

module.exports = { TRACKS, LOAD, FULL_PLAYBOOK, EXIT, size, render, hintOf, trackWord, namedPaths, repoModules, mentionedModules, nameForms, findingsOf, expectedSentences, SWEEP_WORD, GENERIC_MODULE, MODULE_FOLDERS };
