/**
 * REQ-2100 to REQ-2103 — the plain install is the default, the pipeline is the assurance mode
 * (specs/plain-default.spec.md): the unpack default, --assurance and --plain, the block, the lock and upgrade, verify,
 * the setup texts.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = (p) => {
  const d = mkdtempSync(join(tmpdir(), p));
  made.push(d);
  return d;
};
const sh = (cwd, args) => {
  const r = spawnSync(process.execPath, ['builder/cli.js', ...args], { cwd, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
const project = () => {
  const proj = tmp('kit-plain-');
  copyKit(join(proj, 'builder'));
  spawnSync('git', ['init', '-q', '.'], { cwd: proj });
  return proj;
};
const ok = (r) => { assert.equal(r.status, 0, r.out); return r.out; };
const has = (proj, rel) => existsSync(join(proj, ...rel.split('/')));
const at = (proj, rel) => readFileSync(join(proj, ...rel.split('/')), 'utf8');
const lock = (proj) => JSON.parse(readFileSync(join(proj, 'builder.lock.json'), 'utf8'));
const MARK = '<!-- builder-kit:pipeline -->';
const END = '<!-- /builder-kit:pipeline -->';
const inner = (text) => text.slice(text.indexOf(MARK) + MARK.length, text.indexOf(END));
const installedBytes = (proj) => {
  let bytes = 0;
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (['.git', 'builder', 'node_modules'].includes(e.name)) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(md|json|txt|yml|yaml)$/.test(e.name) || /[\\/]\.claude[\\/]/.test(p)) bytes += statSync(p).size;
    }
  };
  walk(proj);
  return bytes;
};
const KIT_WORDS = /persona|subagent|skill|hook|ledger|board|registry|playbook/i;

describe('REQ-2100 — unpack installs the plain layout by default', () => {
  test('red: AC-2100a the plain install is the block, the profile and the lock', () => {
    const proj = project();
    const out = ok(sh(proj, ['unpack', '--tool', 'claude-code']));
    assert.match(out, /^mode: plain/m);
    assert.match(out, /Unpacked \(plain\)/);
    assert.match(out, /upgrade --assurance/);
    assert.match(at(proj, 'CLAUDE.md'), /## Conventions \(builder kit, plain install\)/);
    assert.ok(has(proj, 'PIPELINE_PROFILE.md'));
    assert.equal(lock(proj).install.mode, 'plain');
    for (const absent of ['.claude', 'tasks', 'specs', 'DEFERRED_TASKS.md', 'DECISIONS.md', '.gitignore', 'scripts', '.builder']) assert.equal(has(proj, absent), false, absent);
    assert.deepEqual(Object.keys(lock(proj).files), []);
    assert.ok(installedBytes(proj) < 40000, `plain install ${installedBytes(proj)} bytes (AM-42)`);
  });
  test('red: AC-2100b --assurance installs the kit as before', () => {
    const proj = project();
    const out = ok(sh(proj, ['unpack', '--tool', 'claude-code', '--assurance']));
    assert.match(out, /^mode: assurance/m);
    assert.match(out, /^smart: size first/m);
    assert.match(at(proj, '.claude/skills/build-module-pipeline/SKILL.md'), /size first \(the smart router\)/);
    for (const present of ['.claude/agents/module-builder.md', '.claude/hooks/report-gate.cjs', 'tasks/README.md', 'DEFERRED_TASKS.md', 'DECISIONS.md', 'specs/module-brief.template.md', '.gitignore']) assert.ok(has(proj, present), present);
    assert.match(at(proj, 'CLAUDE.md'), /## Builder pipeline \(module builds\)/);
    assert.equal(lock(proj).install.mode, 'assurance');
    assert.equal(lock(proj).install.smart, true);
  });
  test('red: AC-2100c a kit-only flag implies --assurance; --plain beside one is a usage error', () => {
    for (const flags of [['--tools', 'spec'], ['--lean'], ['--no-smart'], ['--extras']]) {
      const proj = project();
      ok(sh(proj, ['unpack', '--tool', 'claude-code', ...flags]));
      assert.equal(lock(proj).install.mode, 'assurance', flags.join(' '));
    }
    const proj = project();
    const r = sh(proj, ['unpack', '--tool', 'claude-code', '--plain', '--tools', 'spec']);
    assert.equal(r.status, 1);
    assert.match(r.out, /--plain installs no tool group/);
    assert.match(r.out, /--tools/);
    assert.equal(has(proj, 'CLAUDE.md'), false);
  });
  test('red: AC-2100d codex gets the block in AGENTS.md and the reading on the install line', () => {
    const proj = project();
    const out = ok(sh(proj, ['unpack', '--tool', 'codex']));
    assert.match(out, /^codex: the kit on Codex measured a solve-rate gain .*--assurance/m);
    assert.match(at(proj, 'AGENTS.md'), /## Conventions \(builder kit, plain install\)/);
    assert.equal(has(proj, '.codex'), false);
    assert.equal(has(proj, '.agents'), false);
  });
  test('red: AC-2100e several tools: one block per pointer file, the Cursor frame kept', () => {
    const proj = project();
    ok(sh(proj, ['unpack', '--tool', 'claude-code,codex,cursor']));
    for (const f of ['CLAUDE.md', 'AGENTS.md', '.cursor/rules/builder-pipeline.mdc']) {
      const text = at(proj, f);
      assert.equal(text.split(MARK).length, 2, `${f}: one block`);
      assert.match(text, /plain install/);
    }
    assert.match(at(proj, '.cursor/rules/builder-pipeline.mdc'), /^---\ndescription: Builder pipeline/);
    assert.deepEqual(Object.keys(lock(proj).files), ['.cursor/rules/builder-pipeline.mdc']);
  });
});

describe('REQ-2101 — the plain block', () => {
  test('red: AC-2101a at most 12 lines and 1,200 bytes, the seven rules, no kit word, for every tool', () => {
    const proj = project();
    ok(sh(proj, ['unpack', '--tool', 'all']));
    const files = ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', '.cursor/rules/builder-pipeline.mdc', '.github/copilot-instructions.md', '.windsurf/rules/builder-pipeline.md', '.clinerules/builder-pipeline.md', 'CONVENTIONS.md'];
    for (const f of files) {
      const text = at(proj, f);
      const body = inner(text);
      const lines = body.split('\n').filter((l) => l.trim());
      assert.ok(lines.length <= 12, `${f}: ${lines.length} lines`);
      assert.ok(Buffer.byteLength(text.slice(text.indexOf(MARK), text.indexOf(END) + END.length)) <= 1200, f);
      assert.doesNotMatch(body.replace(/`node builder\/cli\.js upgrade --assurance` installs the pipeline/, ''), KIT_WORDS, f);
      for (const rule of [/tests and its typecheck/, /test for every behaviour/, /Weaken no existing test/, /Add no dependency/, /no TODO markers/, /human authors only/, /PIPELINE_PROFILE\.md/, /upgrade --assurance/]) assert.match(body, rule, f);
    }
  });
  test('red: AC-2101b the typecheck command comes from §16 commands.typecheck', () => {
    const proj = project();
    const template = read('PIPELINE_PROFILE.template.md').replace('"typecheck": null', '"typecheck": "npm run typecheck"');
    writeFileSync(join(proj, 'PIPELINE_PROFILE.md'), template);
    ok(sh(proj, ['unpack', '--tool', 'claude-code']));
    assert.match(at(proj, 'CLAUDE.md'), /^- Run the project's tests and `npm run typecheck` before you finish\.$/m);
  });
});

describe('REQ-2102 — the lock, upgrade and verify honour the mode', () => {
  test('red: AC-2102a a lock without mode is an assurance install; upgrade keeps every file', () => {
    const proj = project();
    ok(sh(proj, ['unpack', '--tool', 'claude-code', '--assurance']));
    const l = lock(proj);
    delete l.install.mode;
    writeFileSync(join(proj, 'builder.lock.json'), JSON.stringify(l, null, 2));
    const out = ok(sh(proj, ['upgrade', '--tool', 'claude-code']));
    assert.match(out, /^mode: assurance/m);
    assert.doesNotMatch(out, /kept outside the plain install|pruned/);
    assert.ok(has(proj, '.claude/agents/module-builder.md'));
    assert.equal(lock(proj).install.mode, 'assurance');
  });
  test('red: AC-2102b upgrade --plain narrows: kept, counted, pruned on --prune, a local edit kept', () => {
    const proj = project();
    ok(sh(proj, ['unpack', '--tool', 'claude-code', '--assurance']));
    const count = Object.keys(lock(proj).files).length;
    let out = ok(sh(proj, ['upgrade', '--tool', 'claude-code', '--plain']));
    assert.match(out, new RegExp(`${count} kept outside the plain install`));
    assert.match(at(proj, 'CLAUDE.md'), /plain install/);
    assert.ok(has(proj, '.claude/agents/module-builder.md'));
    assert.equal(lock(proj).install.mode, 'plain');
    appendFileSync(join(proj, '.claude', 'agents', 'module-tester.md'), '\nlocal\n');
    out = ok(sh(proj, ['upgrade', '--tool', 'claude-code', '--plain', '--prune']));
    assert.match(out, /kept \(local edit\):\s+\.claude\/agents\/module-tester\.md/);
    assert.match(out, new RegExp(`${count - 1} removed`));
    assert.equal(has(proj, '.claude/agents/module-builder.md'), false);
    assert.ok(has(proj, '.claude/agents/module-tester.md'));
    assert.deepEqual(Object.keys(lock(proj).files), ['.claude/agents/module-tester.md']);
    assert.ok(has(proj, 'tasks/README.md'), 'project-owned ledgers stay');
  });
  test('red: AC-2102c upgrade --assurance over a plain install adds the kit', () => {
    const proj = project();
    ok(sh(proj, ['unpack', '--tool', 'claude-code']));
    const out = ok(sh(proj, ['upgrade', '--tool', 'claude-code', '--assurance']));
    assert.match(out, /^mode: assurance/m);
    assert.ok(has(proj, '.claude/skills/build-module-pipeline/SKILL.md'));
    assert.match(at(proj, 'CLAUDE.md'), /## Builder pipeline \(module builds\)/);
    assert.doesNotMatch(at(proj, 'CLAUDE.md'), /plain install/);
    assert.equal(lock(proj).install.mode, 'assurance');
    const again = ok(sh(proj, ['upgrade', '--tool', 'claude-code']));
    assert.match(again, /^mode: assurance/m);
  });
  test('red: AC-2102d verify says the mode and skips the pipeline checks on a plain install', () => {
    const proj = project();
    ok(sh(proj, ['unpack', '--tool', 'claude-code']));
    const r = sh(proj, ['verify']);
    assert.match(r.out, /info {2}mode: plain/);
    assert.match(r.out, /SKIP {2}tasks\/README\.md .*\(plain install\)/);
    assert.match(r.out, /SKIP {2}personas installed .*\(plain install\)/);
    assert.match(r.out, /PASS {2}pointer block wired \(CLAUDE\.md\)/);
    assert.doesNotMatch(r.out, /FAIL {2}(tasks|DEFERRED|checkers|\.pipeline|personas)/);
    const proj2 = project();
    ok(sh(proj2, ['unpack', '--tool', 'claude-code', '--assurance']));
    const r2 = sh(proj2, ['verify']);
    assert.match(r2.out, /info {2}mode: assurance/);
    assert.match(r2.out, /PASS {2}tasks\/README\.md/);
    assert.match(r2.out, /PASS {2}personas installed/);
  });
});

describe('REQ-2103 — the setup texts name the two modes', () => {
  test('red: AC-2103a builder-init asks for the mode, setup-builder installs with --assurance, the docs say it', () => {
    assert.match(read('skills/builder-init.md'), /--assurance/);
    assert.match(read('skills/builder-init.md'), /plain/i);
    assert.match(read('skills/setup-builder.md'), /unpack --tool <confirmed-list> --assurance/);
    for (const doc of ['README.md', 'UNPACK.md', 'GUIDE.md', 'FEATURES.md', 'SETUP_PROMPT.md', 'llms.txt', 'adapters/claude-code.md', 'adapters/codex.md']) assert.match(read(doc), /--assurance/, doc);
    assert.match(read('README.md'), /plain install/);
  });
});
