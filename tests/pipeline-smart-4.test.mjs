/**
 * REQ-2065 — the smart install leaves the kit (specs/pipeline-smart-4.spec.md, D202, D203). The router skill,
 * `unpack --smart`, the lock field and the companion file are gone; size-task, the track playbooks and the
 * bite-check changes stay. Measurement: EXPERIMENTS §31 (sixth-01 and seventh-01, pooled).
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const prefix = require('../scripts/lib/prefix-check.cjs');
const sizer = require('../scripts/lib/size-task.cjs');

const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); made.push(d); return d; };
const env = { ...process.env, BUILDER_NO_BASH_CAP: '1' };
const sh = (cwd, args) => {
  const r = spawnSync(process.execPath, ['builder/cli.js', ...args], { cwd, encoding: 'utf8', env });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stderr: r.stderr ?? '' };
};
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
const project = () => { const proj = tmp('kit-smart4-'); copyKit(join(proj, 'builder')); return proj; };
const has = (proj, rel) => existsSync(join(proj, ...rel.split('/')));
const at = (proj, rel) => readFileSync(join(proj, ...rel.split('/')), 'utf8');
const lock = (proj) => JSON.parse(readFileSync(join(proj, 'builder.lock.json'), 'utf8'));

/** Every shipped text file under the given roots (the ledgers and specs are not shipped). */
function shippedTexts() {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(?:md|mjs|cjs|js|json)$/.test(name)) out.push(relative(PACK, p).split('\\').join('/'));
    }
  };
  for (const d of ['scripts', 'hooks', 'skills', 'agents', 'adapters']) walk(join(PACK, d));
  for (const f of ['cli.js', 'README.md', 'GUIDE.md', 'USAGE.md', 'FEATURES.md', 'UNPACK.md']) out.push(f);
  return out;
}

describe('REQ-2065 — the smart install leaves the kit', () => {
  test('red: AC-2065a unpack --smart stops with an error that names §31 and D202; nothing is installed', () => {
    const proj = project();
    const r = sh(proj, ['unpack', '--tool', 'claude-code', '--smart']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.stderr, /--smart was removed/);
    assert.match(r.stderr, /EXPERIMENTS\.md §31, D202/);
    assert.equal(has(proj, '.claude/skills/build-module-pipeline/SKILL.md'), false);
    assert.equal(has(proj, 'builder.lock.json'), false);
  });
  test('red: AC-2065b --no-smart is a no-op; the install is the full skill with no companion file and no lock field', () => {
    const proj = project();
    const u = sh(proj, ['unpack', '--tool', 'claude-code,generic', '--no-smart']);
    assert.equal(u.status, 0, u.out);
    assert.doesNotMatch(u.out, /smart/);
    const up = sh(proj, ['upgrade', '--tool', 'claude-code']);
    assert.equal(up.status, 0, up.out);
    assert.match(at(proj, '.claude/skills/build-module-pipeline/SKILL.md'), /^## Run it$/m);
    assert.equal(has(proj, '.claude/skills/build-module-pipeline/full-pipeline.md'), false);
    assert.equal(has(proj, '.builder/playbooks/full-pipeline.md'), false);
    assert.equal('smart' in lock(proj).install, false);
    for (const f of ['track-small.md', 'track-medium.md', 'track-fix.md', 'track-additive.md']) {
      assert.ok(has(proj, `.claude/skills/build-module-pipeline/references/${f}`), `${f} installs`);
    }
  });
  test('red: AC-2065c prefix-check knows no smart state', () => {
    const proj = project();
    assert.equal(sh(proj, ['unpack', '--tool', 'claude-code', '--lean']).status, 0);
    const j = prefix.measure({ root: proj, tool: 'claude-code' });
    assert.equal(j.ok, true);
    assert.equal('smart' in j, false);
    assert.doesNotMatch(prefix.render(j).join('\n'), /^smart:/m);
    const refs = j.groups.references.files.map((f) => f.path);
    for (const f of ['track-small.md', 'track-medium.md', 'track-fix.md', 'track-additive.md']) assert.ok(refs.some((p) => p.endsWith(`/${f}`)), f);
    assert.equal(refs.some((p) => p.endsWith('/full-pipeline.md')), false);
  });
  test('red: AC-2065d size-task names the pipeline skill for FULL, PLATFORM and RULINGS; the other loads stand', () => {
    for (const t of ['FULL', 'PLATFORM', 'RULINGS']) {
      const r = sizer.size(`Track: ${t}`);
      assert.equal(r.load, 'the pipeline skill', t);
      assert.equal(r.exit, 1, t);
    }
    assert.equal(sizer.FULL_LOAD, 'the pipeline skill');
    assert.deepEqual(sizer.LOAD, { SOLO: 'references/track-small.md', SMALL: 'references/track-small.md', MEDIUM: 'references/track-medium.md', FIX: 'references/track-fix.md', ADDITIVE: 'references/track-additive.md' });
    assert.deepEqual(sizer.render(sizer.size('Track: FULL')).slice(1), ['load: the pipeline skill']);
  });
  test('red: AC-2065e no shipped text keeps the router, the companion file or the flag, except a line that says it was removed', () => {
    const allowFull = new Set(['skills/references/sizing.md']);
    for (const rel of shippedTexts()) {
      const text = readFileSync(join(PACK, ...rel.split('/')), 'utf8');
      assert.doesNotMatch(text, /skills\/smart\//, rel);
      assert.doesNotMatch(text, /smart router|smart install|smart mode/i, rel);
      if (!allowFull.has(rel)) assert.doesNotMatch(text, /full-pipeline\.md/, rel);
      for (const line of text.split('\n')) {
        if (line.includes('--smart')) assert.match(line, /removed/, `${rel}: "${line.trim().slice(0, 80)}"`);
      }
    }
  });
  test('red: AC-2065f skills/smart/ is gone', () => {
    assert.equal(existsSync(join(PACK, 'skills', 'smart')), false);
  });
});
