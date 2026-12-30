/**
 * REQ-2080 — the auditors and the tester on the low model tier (specs/low-tier-auditors.spec.md): the registry key,
 * the install-time tier rewrite for every target, seat-models reading the same list and `--tiers`, the docs.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const profile = require('../scripts/lib/profile.cjs');
const lib = require('../scripts/lib/seat-models.cjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const LOW = ['standards-auditor', 'security-auditor', 'vuln-auditor', 'invariant-auditor', 'module-tester'];
const KEPT = ['module-planner', 'module-builder', 'module-reviewer'];
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });

/** A project with the kit as a package; `settings` fills §16 models and the lowTierAuditors key when given. */
function project({ models = null, lowTier = null } = {}) {
  const proj = mkdtempSync(join(tmpdir(), 'kit-lowtier-'));
  made.push(proj);
  const kit = join(proj, 'node_modules', 'builder-pipeline');
  mkdirSync(kit, { recursive: true });
  copyKit(kit);
  const p = { proj, kit, cli: join(kit, 'cli.js') };
  if (models || lowTier) writeProfile(p, { models, lowTier });
  return p;
}
function writeProfile(p, { models = null, lowTier = null }) {
  let text = read('PIPELINE_PROFILE.template.md');
  text = text.replace(/"models":\s*\{[^}]*\}/, `"models": ${JSON.stringify({ orchestrator: null, strong: null, mid: null, low: null, ...(models || {}) })}`);
  if (lowTier) {
    const before = text;
    text = text.replace(/"lowTierAuditors":\s*\{[^}]*\}/, `"lowTierAuditors": ${JSON.stringify(lowTier)}`);
    assert.notEqual(text, before, 'the template has the lowTierAuditors line');
  }
  writeFileSync(join(p.proj, 'PIPELINE_PROFILE.md'), text);
}
const env = { ...process.env, BUILDER_NO_BASH_CAP: '1' };
const cli = (p, args) => spawnSync(process.execPath, [p.cli, ...args], { cwd: p.proj, encoding: 'utf8', env });
const script = (p, args = []) => spawnSync(process.execPath, [join(p.kit, 'scripts', 'seat-models.mjs'), ...args], { cwd: p.proj, encoding: 'utf8', env });
const ok = (r) => { assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout + r.stderr; };
const agent = (p, name) => readFileSync(join(p.proj, '.claude', 'agents', `${name}.md`), 'utf8');
const model = (text) => (text.match(/^model: (.*)$/m) || [])[1];

describe('REQ-2080 — the registry key and the template (AC-2080a)', () => {
  test('red: features.lowTierAuditors is experimental-off with the five seats and the §27 experiment', () => {
    const f = profile.FEATURES.lowTierAuditors;
    assert.ok(f, 'no lowTierAuditors key');
    assert.equal(f.defaults.state, 'experimental-off');
    assert.deepEqual(f.defaults.seats, LOW);
    assert.equal(f.experiment, '§27');
    assert.equal(profile.DEFAULTS.models.low, null);
  });
  test('red: the template carries the same line and models.low', () => {
    const tpl = read('PIPELINE_PROFILE.template.md');
    assert.match(tpl, /"lowTierAuditors":\s*\{ "state": "experimental-off", "seats": \["standards-auditor", "security-auditor", "vuln-auditor", "invariant-auditor", "module-tester"\] \}/);
    assert.match(tpl, /"models": \{ "orchestrator": null, "strong": "<id>", "mid": "<id>", "low": null \}/);
    assert.match(tpl, /features\.lowTierAuditors/);
    const { found, errors } = profile.parse(tpl);
    assert.ok(found);
    assert.deepEqual(errors.filter((e) => !/unfilled placeholder/.test(e)), []);
  });
  test('red: lowTierSeats reads the key; withTier changes the tier line alone', () => {
    assert.deepEqual(lib.lowTierSeats({}), []);
    assert.deepEqual(lib.lowTierSeats({ features: { lowTierAuditors: { state: 'experimental-off', seats: LOW } } }), []);
    assert.deepEqual(lib.lowTierSeats({ features: { lowTierAuditors: { state: 'on', seats: ['vuln-auditor', ' module-tester '] } } }), ['vuln-auditor', 'module-tester']);
    const persona = read('agents/module-tester.md');
    const low = lib.withTier(persona, 'low');
    assert.match(low, /^tier: low$/m);
    assert.equal(low.replace(/^tier:.*$/m, 'TIER'), persona.replace(/^tier:.*$/m, 'TIER'));
    assert.equal(lib.withTier('no frontmatter', 'low'), 'no frontmatter');
  });
});

describe('REQ-2080 — the Claude Code install with the key on (AC-2080b)', () => {
  test('red: the five seats render at haiku, the planner, builder and reviewer at sonnet, one line printed, personas untouched', () => {
    const p = project({ lowTier: { state: 'on', seats: LOW } });
    const out = ok(cli(p, ['unpack', '--assurance', '--tool', 'claude-code']));
    assert.match(out, /^low tier \(features\.lowTierAuditors\): standards-auditor, security-auditor, vuln-auditor, invariant-auditor, module-tester \(low=haiku for Claude Code\)$/m);
    for (const s of LOW) assert.equal(model(agent(p, s)), 'haiku', s);
    for (const s of KEPT) assert.equal(model(agent(p, s)), 'sonnet', s);
    for (const s of LOW) assert.match(readFileSync(join(p.kit, 'agents', `${s}.md`), 'utf8'), /^tier: (strong|mid)/m, `${s} persona on disk`);
  });
});

describe('REQ-2080 — off or absent, the install is byte-identical (AC-2080c)', () => {
  test('red: no key and the key off install the same agents; the key on changes the model line of the five seats alone', () => {
    const none = project();
    const off = project({ lowTier: { state: 'experimental-off', seats: LOW } });
    const on = project({ lowTier: { state: 'on', seats: LOW } });
    for (const p of [none, off]) assert.doesNotMatch(ok(cli(p, ['unpack', '--assurance', '--tool', 'claude-code'])), /low tier \(features\.lowTierAuditors\)/);
    ok(cli(on, ['unpack', '--assurance', '--tool', 'claude-code']));
    for (const s of [...LOW, ...KEPT]) {
      assert.equal(agent(off, s), agent(none, s), s);
      if (KEPT.includes(s)) assert.equal(agent(on, s), agent(none, s), s);
      else assert.equal(agent(on, s).replace(/^model: haiku$/m, 'model: sonnet'), agent(none, s), s);
    }
  });
});

describe('REQ-2080 — seats and models.low, then seat-models (AC-2080d)', () => {
  test('red: one seat in the list takes models.low; the rest keep --models strong; seat-models is in step and --tiers lists the tiers', () => {
    const p = project({ models: { low: 'claude-haiku-5-5' }, lowTier: { state: 'on', seats: ['vuln-auditor'] } });
    const out = ok(cli(p, ['unpack', '--assurance', '--tool', 'claude-code', '--models', 'strong=claude-sonnet-5-5']));
    assert.match(out, /^low tier \(features\.lowTierAuditors\): vuln-auditor \(low=claude-haiku-5-5 for Claude Code\)$/m);
    assert.equal(model(agent(p, 'vuln-auditor')), 'claude-haiku-5-5');
    assert.equal(model(agent(p, 'standards-auditor')), 'claude-sonnet-5-5');
    assert.equal(model(agent(p, 'module-tester')), 'claude-sonnet-5-5');
    const r = script(p);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^low tier \(features\.lowTierAuditors\): vuln-auditor$/m);
    assert.match(r.stdout, /^seat models: in step — \d+ agent\(s\) on the declared models \(low=claude-haiku-5-5\)$/m);
    const t = ok(script(p, ['--tiers']));
    assert.match(t, /^tier: vuln-auditor low \(features\.lowTierAuditors\)$/m);
    assert.match(t, /^tier: standards-auditor strong$/m);
    assert.match(t, /^tier: module-planner strong$/m);
    const j = JSON.parse(ok(script(p, ['--json'])));
    assert.deepEqual(j.lowTier, ['vuln-auditor']);
    assert.equal(j.entries.find((e) => e.name === 'vuln-auditor').lowTier, true);
    assert.equal(j.entries.find((e) => e.name === 'vuln-auditor').tier, 'low');
    assert.equal(j.entries.find((e) => e.name === 'standards-auditor').lowTier, undefined);
  });
});

describe('REQ-2080 — the Codex target (AC-2080e)', () => {
  test('red: the five TOML agents carry the codex low model; the builder carries no model line', () => {
    const p = project({ lowTier: { state: 'on', seats: LOW } });
    const out = ok(cli(p, ['unpack', '--assurance', '--tool', 'codex', '--models', 'codex.low=gpt-5-mini']));
    assert.match(out, /^low tier \(features\.lowTierAuditors\): .* \(low=haiku for Claude Code, codex low=gpt-5-mini\)$/m);
    const toml = (name) => readFileSync(join(p.proj, '.codex', 'agents', `${name}.toml`), 'utf8');
    for (const s of LOW) assert.match(toml(s), /^model = "gpt-5-mini"$/m, s);
    assert.doesNotMatch(toml('module-builder'), /^model = /m);
  });
});

describe('REQ-2080 — the key turned off after an install reads as drift (AC-2080f)', () => {
  test('red: seat-models exits 1 with one DRIFT line per moved seat; --write puts them back', () => {
    const p = project({ models: { strong: 'claude-sonnet-5-5', mid: 'claude-sonnet-5-5', low: 'claude-haiku-5-5' }, lowTier: { state: 'on', seats: LOW } });
    ok(cli(p, ['unpack', '--assurance', '--tool', 'claude-code']));
    ok(script(p));
    writeProfile(p, { models: { strong: 'claude-sonnet-5-5', mid: 'claude-sonnet-5-5', low: 'claude-haiku-5-5' }, lowTier: { state: 'experimental-off', seats: LOW } });
    const r = script(p);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const drift = r.stdout.split('\n').filter((l) => l.startsWith('DRIFT:'));
    assert.equal(drift.length, LOW.length, r.stdout);
    assert.match(r.stdout, /DRIFT: \.claude\/agents\/module-tester\.md runs claude-haiku-5-5, profile §16 declares strong=claude-sonnet-5-5/);
    assert.match(r.stdout, /DRIFT: \.claude\/agents\/vuln-auditor\.md runs claude-haiku-5-5, profile §16 declares mid=claude-sonnet-5-5/);
    assert.doesNotMatch(r.stdout, /low tier \(features\.lowTierAuditors\)/);
    ok(script(p, ['--write']));
    for (const s of LOW) assert.equal(model(agent(p, s)), 'claude-sonnet-5-5', s);
    ok(script(p));
    assert.ok(existsSync(join(p.proj, 'builder.lock.json')));
  });
});

describe('REQ-2080 — the docs name the key (AC-2080g)', () => {
  test('red: FEATURES, USAGE, the adapter page, the template §12 and EXPERIMENTS §27', () => {
    for (const f of ['FEATURES.md', 'USAGE.md', 'adapters/claude-code.md', 'PIPELINE_PROFILE.template.md']) assert.match(read(f), /lowTierAuditors/, f);
    assert.match(read('FEATURES.md'), /^\| `lowTierAuditors` \|.*REQ-2080.*\| any \| \[§27\]\(EXPERIMENTS\.md\), \[spec\]\(specs\/low-tier-auditors\.spec\.md\) \|$/m);
    const exp = read('EXPERIMENTS.md');
    const s27 = exp.slice(exp.indexOf('## 27. '), exp.indexOf('## 28. '));
    assert.match(s27, /### Low tier for the auditors and the tester — `lowTierAuditors`/);
    for (const must of ['REQ-2080', 'D219', 'E-low', 'Keep rule', '0.87', 'not yet measured']) assert.ok(s27.includes(must), `§27 lacks ${must}`);
    assert.match(read('CHANGELOG.md'), /## \[Unreleased\][\s\S]*lowTierAuditors/);
    assert.match(read('DECISIONS.md'), /^\| D219 \|.*low-tier-auditors/m);
    assert.match(read('DECISIONS.md'), /^\| D221 \|.*low-tier-auditors/m);
  });
  test('red: every requirement id in the spec is named by a test in this file', () => {
    const spec = read('specs/low-tier-auditors.spec.md');
    const ids = [...new Set([...spec.matchAll(/^\| (REQ-\d+) \|/gm)].map((m) => m[1]))];
    const me = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    assert.deepEqual(ids.filter((id) => !me.includes(id)), []);
  });
});
