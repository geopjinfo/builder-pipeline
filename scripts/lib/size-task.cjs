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
 * track, D147). (2) A phrase for a new bounded context is FULL. (3) A new dependency, a new permission key or a named
 * protected path is ADDITIVE: no small track admits them. (4) The files the brief names, classified as track-check
 * classifies a diff: production source files and their module directories against the SMALL limit (and the MEDIUM
 * limit with `medium`); additions it names (a migration, a table, a public operation) against the one-addition rule.
 * (5) With nothing named, the answer is SMALL: the size is a floor, the measured diff escalates it (REQ-2003), and
 * nothing de-escalates.
 *
 * The answer carries `load`: the playbook the router reads for that size (`references/track-small.md`,
 * `references/track-medium.md`, or the full playbook). Exit codes follow track-check: SOLO and SMALL 0, MEDIUM 3,
 * everything that loads the full playbook 1, a bad argument 2.
 *
 * A free check: it reads no PIPELINE_PROFILE.md feature and has no off state. The orchestrator, which reads §16
 * anyway, passes `--medium` and `--solo` only when those features are on (as for track-check, D145). Pure over the
 * brief text; the CLI reads the file.
 */
const trackCheck = require('./track-check.cjs');

const TRACKS = ['SOLO', 'SMALL', 'MEDIUM', 'FIX', 'ADDITIVE', 'FULL', 'PLATFORM', 'RULINGS'];
/** The playbook each answer loads. The full playbook sits beside the router skill on a smart install. */
const FULL_PLAYBOOK = 'full-pipeline.md';
const LOAD = { SOLO: 'references/track-small.md', SMALL: 'references/track-small.md', MEDIUM: 'references/track-medium.md' };
const EXIT = { SOLO: 0, SMALL: 0, MEDIUM: 3 };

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
  { kind: 'migration', re: /\bnew (?:migration|table|column|schema)\b|\bmigrations?\b|\bschema change\b/i },
  { kind: 'operation', re: /\bnew (?:public )?(?:route|endpoint|operation|command|handler|query parameter|report kind|api)\b|\bpublic operation\b/i },
];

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
 * The reading of one brief.
 * @param {string} text  the brief
 * @param {{ maxFiles?: number, medium?: number|null, solo?: number|null, src?: string[], protected?: string[] }} o
 * @returns {{ ok: true, track, reason, load, exit, hint, human, files, modules, additions, signals, named }}
 */
function size(text, { maxFiles = trackCheck.DEFAULT_MAX_FILES, medium = null, solo = null, src = trackCheck.DEFAULT_SRC, protected: protectedPaths = [] } = {}) {
  const body = String(text || '');
  // "no new route", "without a new dependency": a denial names the thing to say it is absent; it is not a signal.
  const positive = body.replace(NEGATED, ' ');
  const hint = hintOf(body);
  const humanMatch = HUMAN_LINE.exec(body);
  const human = humanMatch ? humanMatch[1].toLowerCase() : 'available';
  const named = namedPaths(body);
  const files = named.filter((p) => trackCheck.kindOf(p) === 'source');
  const other = named.filter((p) => trackCheck.kindOf(p) !== 'source');
  const modules = [...new Set(files.map((f) => trackCheck.moduleOf(f, src)))].sort();
  const additions = ADDITIONS.filter((a) => a.re.test(positive)).map((a) => a.kind);
  const signals = [];
  if (FULL_PHRASES.some((re) => re.test(positive))) signals.push('new bounded context');
  if (DEPENDENCY_PHRASES.some((re) => re.test(positive))) signals.push('new dependency');
  if (PERMISSION_PHRASES.some((re) => re.test(positive))) signals.push('new permission key');
  const guarded = named.filter((p) => under(p, protectedPaths.map((x) => String(x).replace(/\\/g, '/').replace(/^\.\//, ''))));
  if (guarded.length) signals.push(`protected path ${guarded.join(', ')}`);

  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const where = modules.length ? ` in ${modules.join(', ')}` : '';
  const counted = files.length ? `${plural(files.length, 'source file')} named${where}` : 'no source file named';
  const finish = (track, reason) => ({ ok: true, track, reason, load: LOAD[track] || FULL_PLAYBOOK, exit: EXIT[track] ?? 1, hint: hint ? hint.value : null, human, files, modules, additions, signals, named: { source: files, other } });

  // (1) the brief names the track
  const word = trackWord(hint && hint.value);
  if (word) {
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
  // (4) the named files and additions against the limits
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
  // (5) the floor
  const tail = files.length ? ', no addition, no dependency' : ': the size is a floor; track-check measures the diff after the builder returns';
  return finish('SMALL', `${counted}${tail}`);
}

/** The two lines to print: the answer and the playbook to load. */
const render = (r) => [`SIZE: ${r.track} — ${r.reason}`, `load: ${r.load}`];

module.exports = { TRACKS, LOAD, FULL_PLAYBOOK, EXIT, size, render, hintOf, trackWord, namedPaths };
