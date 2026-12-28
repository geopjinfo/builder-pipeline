'use strict';
/**
 * prefix-check — what a session loads before its first word, by group (specs/pipeline-cost-5.spec.md REQ-2040,
 * D164).
 *
 * WHY. The third bed measured a fixed 0.3 to 0.5 USD per run over the bare agent on the cheap task kinds: the price of
 * the instruction files every session reads before it starts. The install byte count (REQ-2037) says what lands on
 * disk; it does not say what a session reads. A Claude Code session reads the pointer block in `CLAUDE.md` and the
 * pipeline skill every run, the skill's references only when the skill points at one, and one agent file per seat it
 * dispatches. Those are four different costs, and the one worth cutting is the first two: the prefix.
 *
 * `measure({ root, tool })` reads the installed files for `tool` (default `claude-code`) and returns
 *   { ok: true, tool, groups: { session, skill, references, seats }, prefixBytes, prefixTokens }
 * where each group is { files: [{ path, bytes, tokens }], bytes, tokens }. `session` is the kit's pointer block (the
 * text between the markers, not the whole file: the rest is the project's). `prefixBytes` is session plus skill;
 * tokens are bytes / 4, rounded up, and labelled `~` wherever printed: an estimate, not a tokenizer. A project with
 * neither a pointer block nor the pipeline skill for the tool is { ok: false, error }.
 *
 * Two of those costs are printed apart (specs/codex-target.spec.md REQ-2077): `alwaysOn`, the pointer block, which
 * the host reads on every turn of every session, and `onInvoke`, the skill, which it reads when the skill triggers.
 * Their sum is the prefix of a pipeline run. A comparison between installs uses the always-on figure; a comparison
 * between runs uses `PREFIX:`. `--max-always-on-tokens N` gates the first.
 *
 * No §16 feature, no off state: a free check. Reads files only.
 */
const fs = require('node:fs');
const path = require('node:path');

const MARKER = '<!-- builder-kit:pipeline -->';
const MARKER_END = '<!-- /builder-kit:pipeline -->';
const BYTES_PER_TOKEN = 4;
/** The smart install's companion file: the whole pipeline, beside the router skill (specs/pipeline-smart.spec.md REQ-2054). */
const FULL_PLAYBOOK = 'full-pipeline.md';

/** The highlight line of the host's own always-on figure: over it, the host flags the block (REQ-2077). */
const ALWAYS_ON_TOKENS = 2000;
/** A seat file: Markdown for Claude Code, Antigravity and the prompt-file tools; TOML for Codex's custom agents. */
const SEAT_FILE = /\.(?:md|toml)$/;

/** Where each native tool keeps the files a session loads. The dotBuilder tools share the folder layout. */
const TOOLS = {
  'claude-code': { pointer: 'CLAUDE.md', skill: '.claude/skills/build-module-pipeline/SKILL.md', references: '.claude/skills/build-module-pipeline/references', agents: '.claude/agents' },
  codex: { pointer: 'AGENTS.md', skill: '.agents/skills/build-module-pipeline/SKILL.md', references: '.agents/skills/build-module-pipeline/references', agents: '.codex/agents' },
  antigravity: { pointer: 'AGENTS.md', skill: '.agents/skills/build-module-pipeline/SKILL.md', references: '.agents/skills/build-module-pipeline/references', agents: '.agents/agents' },
  generic: { pointer: 'AGENTS.md', skill: '.builder/playbooks/build-module-pipeline.md', references: '.builder/playbooks/references', agents: '.builder/personas' },
};
const GROUPS = ['session', 'skill', 'references', 'seats'];

const EXIT = Object.freeze({ ok: 0, over: 1, error: 2 });

const tokens = (bytes) => Math.ceil(bytes / BYTES_PER_TOKEN);
const posix = (p) => p.split(path.sep).join('/');

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** The pointer block's text, or null when the file has no kit block. */
function pointerBlock(text) {
  if (typeof text !== 'string') return null;
  const a = text.indexOf(MARKER);
  const b = text.indexOf(MARKER_END, a + MARKER.length);
  if (a === -1 || b === -1) return null;
  return text.slice(a, b + MARKER_END.length);
}

const entry = (rel, text) => ({ path: rel, bytes: Buffer.byteLength(text, 'utf8'), tokens: tokens(Buffer.byteLength(text, 'utf8')) });
const group = (files) => ({ files, bytes: files.reduce((n, f) => n + f.bytes, 0), tokens: files.reduce((n, f) => n + f.tokens, 0) });

function filesIn(root, dir) {
  let names = [];
  try {
    names = fs.readdirSync(path.join(root, dir), { withFileTypes: true }).filter((d) => d.isFile() && SEAT_FILE.test(d.name)).map((d) => d.name).sort();
  } catch {
    return [];
  }
  return names.map((n) => entry(posix(path.join(dir, n)), readText(path.join(root, dir, n)) || ''));
}

function measure({ root = process.cwd(), tool = 'claude-code' } = {}) {
  const t = TOOLS[tool];
  if (!t) return { ok: false, error: `unknown tool ${tool} (one of ${Object.keys(TOOLS).join(', ')})` };
  const block = pointerBlock(readText(path.join(root, t.pointer)));
  const skillText = readText(path.join(root, t.skill));
  if (block === null && skillText === null) return { ok: false, error: `no kit install for ${tool}` };
  const session = group(block === null ? [] : [entry(`${t.pointer} (pointer block)`, block)]);
  const skill = group(skillText === null ? [] : [entry(t.skill, skillText)]);
  // A smart install (REQ-2054) keeps the full pipeline beside the router skill; it loads on demand, with the references.
  const fullPath = path.posix.join(path.posix.dirname(t.skill), FULL_PLAYBOOK);
  const fullText = readText(path.join(root, fullPath));
  const smart = fullText !== null;
  const references = group([...filesIn(root, t.references), ...(smart ? [entry(fullPath, fullText)] : [])]);
  const seats = group(filesIn(root, t.agents));
  const prefixBytes = session.bytes + skill.bytes;
  const figure = (g) => ({ bytes: g.bytes, tokens: tokens(g.bytes) });
  return {
    ok: true,
    tool,
    smart,
    groups: { session, skill, references, seats },
    alwaysOn: figure(session),
    onInvoke: figure(skill),
    prefixBytes,
    prefixTokens: tokens(prefixBytes),
  };
}

/**
 * The report lines: one per file under its group heading, one total per group, the two figures of REQ-2077, the
 * PREFIX line last.
 */
function render(result) {
  const out = [];
  for (const name of GROUPS) {
    const g = result.groups[name];
    out.push(`${name}: ${g.bytes} bytes (~${g.tokens} tokens, ${g.files.length} file${g.files.length === 1 ? '' : 's'})`);
    for (const f of g.files) out.push(`  ${f.path}  ${f.bytes} bytes (~${f.tokens} tokens)`);
  }
  if (result.smart) out.push(`smart: the skill is the router; ${FULL_PLAYBOOK} and one track playbook load on demand`);
  out.push(`ALWAYS-ON: ${result.alwaysOn.bytes} bytes (~${result.alwaysOn.tokens} tokens) — the pointer block, read on every turn`);
  out.push(`ON-INVOKE: ${result.onInvoke.bytes} bytes (~${result.onInvoke.tokens} tokens) — the pipeline skill, read when it triggers`);
  out.push(`PREFIX: ${result.prefixBytes} bytes (~${result.prefixTokens} tokens)`);
  return out;
}

/** Which gate the result is over: `prefix` (over `maxKb`), `alwaysOn` (over `maxAlwaysOnTokens`), or null. */
function over(result, { maxKb = null, maxAlwaysOnTokens = null } = {}) {
  if (maxKb !== null && result.prefixBytes > maxKb * 1024) return 'prefix';
  if (maxAlwaysOnTokens !== null && result.alwaysOn.tokens > maxAlwaysOnTokens) return 'alwaysOn';
  return null;
}

/** 0, or 1 when a gate is set and the result is over it. `maxKb` alone keeps the REQ-2040 call shape. */
const exitCode = (result, maxKb = null, maxAlwaysOnTokens = null) => (over(result, { maxKb, maxAlwaysOnTokens }) ? EXIT.over : EXIT.ok);

module.exports = { measure, render, exitCode, over, pointerBlock, TOOLS, GROUPS, EXIT, MARKER, MARKER_END, BYTES_PER_TOKEN, FULL_PLAYBOOK, ALWAYS_ON_TOKENS, SEAT_FILE };
