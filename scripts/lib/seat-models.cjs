/**
 * Seat model parity (specs/pipeline-cost-3.spec.md REQ-2021, REQ-2031; D150, D151). Rule and reading of
 * `npx builder-pipeline run seat-models`.
 *
 * WHY. A persona declares a tier (`strong` | `mid`); the Claude Code install writes a `model:` line from the tier →
 * model map (opus / sonnet by default, or `--models`). Profile §16 `models.strong` / `models.mid` is where a project
 * declares its models, but until pipeline-cost-3 the install never read it: the benchmark pinned both to
 * claude-sonnet-5-5 and the seats still ran Opus, 76 to 83 percent of the kit's cost (plan of 20 November 2026).
 * Two rules close the gap: the install reads §16 (cli.js), and this check reads the installed agents back against it.
 *
 * `check(root, kitRoot, settings)` → { declared, entries, drift }. `declared` is the §16 map with placeholders and
 * nulls removed; `entries` one per installed `.claude/agents/*.md` whose name is a kit persona (`builder-` prefix
 * stripped), with its tier (from the kit's neutral `agents/**.md` and `skills-extra/<name>/agents/`), the model installed and the model expected;
 * `drift` the entries whose model differs from the declared one for their tier. A tier with no declared model is in
 * step by definition. A project-owned agent (no kit persona of that name) is skipped.
 *
 * `write(root, result)` rewrites the `model:` line of every drifted agent and refreshes its builder.lock.json hash,
 * so the next `upgrade` sees a kit-owned file, not a local edit.
 *
 * `features.lowTierAuditors` (specs/low-tier-auditors.spec.md REQ-2080, D221): while the key is active, the seats it
 * names run at the `low` tier whatever their persona declares. `lowTierSeats(settings)` is that list (empty when the
 * key is off); `withTier(text, tier)` is the rewrite the installer applies to the persona text; `kitTiers` applies the
 * same list so the check expects the low model for those seats.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const TIERS = ['strong', 'mid', 'low'];
const PLACEHOLDER = /<[^<>\n]{2,80}>/;
const AGENTS_DIR = path.join('.claude', 'agents');
const LOCK_FILE = 'builder.lock.json';

/** The models profile §16 declares, by tier: strings only, no unfilled placeholder. */
function declaredModels(settings) {
  const out = {};
  for (const tier of TIERS) {
    const v = settings?.models?.[tier];
    if (typeof v === 'string' && v.trim() && !PLACEHOLDER.test(v)) out[tier] = v.trim();
  }
  return out;
}

const frontmatter = (text) => {
  if (!text.startsWith('---')) return null;
  const end = text.indexOf('\n---', 3);
  return end === -1 ? null : text.slice(3, end);
};
const field = (fm, key) => ((fm.match(new RegExp(`^${key}:[ \\t]*(.*)$`, 'm')) || [])[1] || '').split('#')[0].trim();

/** The extra skills' persona folders: `skills-extra/<name>/agents/`. */
function extrasAgentDirs(kitRoot) {
  const base = path.join(kitRoot, 'skills-extra');
  let names = [];
  try { names = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; }
  return names.map((n) => path.join(base, n, 'agents')).filter((d) => fs.existsSync(d));
}

const ACTIVE_STATES = new Set(['on', 'unmeasured', 'experimental-on']);

/** The seats `features.lowTierAuditors` moves to the low tier: its `seats` list while the key is active, else []. */
function lowTierSeats(settings) {
  const f = settings?.features?.lowTierAuditors;
  if (!f || !ACTIVE_STATES.has(f.state)) return [];
  return Array.isArray(f.seats) ? f.seats.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : [];
}

/** The persona text with its frontmatter `tier:` line set to `tier` (added when absent); the rest byte for byte. */
function withTier(text, tier) {
  const fm = frontmatter(text);
  if (fm === null) return text;
  const end = text.indexOf('\n---', 3);
  const head = text.slice(0, end);
  const next = /^tier:.*$/m.test(head) ? head.replace(/^tier:.*$/m, `tier: ${tier}`) : `${head}\ntier: ${tier}`;
  return next + text.slice(end);
}

/**
 * The kit's personas by name → tier, from `agents/*.md`, `agents/experimental/*.md` and `skills-extra/<name>/agents/`;
 * the seats `features.lowTierAuditors` names read `low` while the key is active in `settings`.
 */
function kitTiers(kitRoot, settings = null) {
  const out = {};
  for (const dir of [path.join(kitRoot, 'agents'), path.join(kitRoot, 'agents', 'experimental'), ...extrasAgentDirs(kitRoot)]) {
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')); } catch { continue; }
    for (const f of files) {
      const fm = frontmatter(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (!fm) continue;
      const name = field(fm, 'name') || path.basename(f, '.md');
      out[name] = field(fm, 'tier') || 'strong';
      out[path.basename(f, '.md')] = out[name];
    }
  }
  for (const seat of lowTierSeats(settings)) if (Object.prototype.hasOwnProperty.call(out, seat)) out[seat] = 'low';
  return out;
}

function check(root, kitRoot, settings) {
  const declared = declaredModels(settings);
  const tiers = kitTiers(kitRoot, settings);
  const lowTier = lowTierSeats(settings);
  const dir = path.join(root, AGENTS_DIR);
  const entries = [];
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort(); } catch { files = []; }
  for (const f of files) {
    const abs = path.join(dir, f);
    const text = fs.readFileSync(abs, 'utf8');
    const fm = frontmatter(text);
    if (!fm) continue;
    const stem = path.basename(f, '.md');
    const key = Object.prototype.hasOwnProperty.call(tiers, stem) ? stem : stem.replace(/^builder-/, '');
    if (!Object.prototype.hasOwnProperty.call(tiers, key)) continue;
    const tier = tiers[key];
    const model = field(fm, 'model');
    const expected = declared[tier] ?? null;
    const moved = lowTier.includes(key);
    entries.push({ file: `${AGENTS_DIR.split(path.sep).join('/')}/${f}`, name: stem, tier, model, expected, ok: expected === null || model === expected, ...(moved ? { lowTier: true } : {}) });
  }
  return { declared, lowTier, entries, drift: entries.filter((e) => !e.ok) };
}

/**
 * `seat models: …` lines: one verdict line, or one `DRIFT:` line per agent. With `tiers`, one `tier: <seat> <tier>`
 * line per installed kit agent first, marking the seats `features.lowTierAuditors` moved (REQ-2080).
 */
function render(result, { tiers = false } = {}) {
  const lines = [];
  if (tiers) for (const e of result.entries) lines.push(`tier: ${e.name} ${e.tier}${e.lowTier ? ' (features.lowTierAuditors)' : ''}`);
  if (result.lowTier?.length) lines.push(`low tier (features.lowTierAuditors): ${result.lowTier.join(', ')}`);
  const declared = Object.entries(result.declared).map(([k, v]) => `${k}=${v}`).join(', ');
  if (!declared) return [...lines, 'seat models: profile §16 declares no strong or mid model — nothing to compare'];
  if (!result.entries.length) return [...lines, `seat models: no kit agent installed under ${AGENTS_DIR.split(path.sep).join('/')} (declared ${declared})`];
  if (!result.drift.length) return [...lines, `seat models: in step — ${result.entries.length} agent(s) on the declared models (${declared})`];
  return [...lines, ...result.drift.map((e) => `DRIFT: ${e.file} runs ${e.model || '(no model line)'}, profile §16 declares ${e.tier}=${e.expected}`)];
}

const shaOf = (text) => crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

/** Rewrite the model line of every drifted agent; refresh its lock hash. Returns the files written. */
function write(root, result) {
  const written = [];
  let lock = null;
  const lockPath = path.join(root, LOCK_FILE);
  try { lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')); } catch { lock = null; }
  for (const e of result.drift) {
    const abs = path.join(root, ...e.file.split('/'));
    const text = fs.readFileSync(abs, 'utf8');
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const next = /^model:.*$/m.test(text)
      ? text.replace(/^model:.*$/m, `model: ${e.expected}`)
      : text.replace(/^---(\r?\n)/, `---$1model: ${e.expected}$1`);
    fs.writeFileSync(abs, next.split(/\r?\n/).join(eol));
    if (lock?.files && Object.prototype.hasOwnProperty.call(lock.files, e.file)) lock.files[e.file] = shaOf(next);
    written.push(e.file);
  }
  if (written.length && lock) fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n');
  return written;
}

module.exports = { TIERS, declaredModels, extrasAgentDirs, lowTierSeats, withTier, kitTiers, check, render, write };
