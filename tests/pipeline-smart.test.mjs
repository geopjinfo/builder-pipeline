/**
 * REQ-2051 to REQ-2055 — the smart install: size-task (the sizer), the router skill, the track playbooks,
 * `unpack --smart` and prefix-check on a smart install (specs/pipeline-smart.spec.md). Measurement: EXPERIMENTS §31.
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
const lib = require('../scripts/lib/size-task.cjs');
const toolGroups = require('../scripts/lib/tool-groups.cjs');
const prefix = require('../scripts/lib/prefix-check.cjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const tmp = (p) => {
  const d = mkdtempSync(join(tmpdir(), p));
  made.push(d);
  return d;
};
const env = { ...process.env, BUILDER_NO_BASH_CAP: '1' };
const sh = (cwd, cmd, args) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
};
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
function project() {
  const proj = tmp('kit-smart-');
  copyKit(join(proj, 'builder'));
  return proj;
}
const cli = (proj, args) => sh(proj, process.execPath, ['builder/cli.js', ...args]);
const ok = (r) => { assert.equal(r.status, 0, r.out); return r.out; };
const has = (proj, rel) => existsSync(join(proj, ...rel.split('/')));
const at = (proj, rel) => readFileSync(join(proj, ...rel.split('/')), 'utf8');
const lock = (proj) => JSON.parse(readFileSync(join(proj, 'builder.lock.json'), 'utf8'));
const sizeTask = (cwd, args) => sh(cwd, process.execPath, [join(PACK, 'scripts', 'size-task.mjs'), ...args]);
const frontmatter = (text) => Object.fromEntries([...text.replace(/^---\r?\n([\s\S]*?)\r?\n---/, '$1').split('\n')].map((l) => l.split(/:\s(.*)/)).filter((p) => p.length > 1).map(([k, v]) => [k, v]));
const links = (text) => [...new Set([...text.matchAll(/(?<![\w/.-])references\/([\w.-]+\.md)/g)].map((m) => m[1]))];

const FULL = read('skills/build-module-pipeline.md');
const ROUTER = read('skills/smart/build-module-pipeline.md');
const SMALL = read('skills/references/track-small.md');
const MEDIUM = read('skills/references/track-medium.md');

describe('REQ-2051 — size-task reads the brief before the diff exists', () => {
  test('red: AC-2051a two files in one module, no addition → SMALL, the small playbook, exit 0', () => {
    const r = sizeTask(PACK, ['--text', 'Fix the total in src/report/sum.ts and src/report/format.ts.']);
    assert.equal(r.status, 0, r.out);
    assert.equal(r.stdout.trim(), 'SIZE: SMALL — 2 source files named in report, no addition, no dependency\nload: references/track-small.md');
  });
  test('red: AC-2051b a Size hint: or Track: line that names a track wins, exit 1 and the full playbook above MEDIUM', () => {
    const r = sizeTask(PACK, ['--text', '**Size hint:** `ADDITIVE` — a new field on report\nsrc/report/a.ts']);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^SIZE: ADDITIVE — the brief's Size hint: line says ADDITIVE$/m);
    assert.match(r.stdout, /^load: references\/track-additive\.md$/m); // REQ-2063: ADDITIVE has its own playbook on the smart install
    assert.equal(lib.size('Track: FULL').track, 'FULL');
    assert.equal(lib.size('Track: FULL').load, 'full-pipeline.md');
    assert.equal(lib.size('Track: RULINGS').exit, 1);
  });
  test('red: AC-2051c one addition is MEDIUM with --medium (exit 3) and ADDITIVE without it', () => {
    const on = sizeTask(PACK, ['--text', 'Add a new migration for src/billing/invoice.ts', '--medium']);
    assert.equal(on.status, 3, on.out);
    assert.match(on.stdout, /^SIZE: MEDIUM — 1 source file named in billing, one addition \(migration\), limit 6$/m);
    assert.match(on.stdout, /^load: references\/track-medium\.md$/m);
    const off = sizeTask(PACK, ['--text', 'Add a new migration for src/billing/invoice.ts']);
    assert.equal(off.status, 1);
    assert.match(off.stdout, /^SIZE: ADDITIVE — one addition \(migration\) and features\.mediumTrack is off$/m);
    assert.equal(lib.size('Size hint: MEDIUM').track, 'ADDITIVE', 'MEDIUM named with the feature off is not offered');
    assert.equal(lib.size('Size hint: MEDIUM', { medium: 6 }).track, 'MEDIUM');
  });
  test('red: AC-2051d what no small track admits: two modules, a new bounded context, a dependency, a permission key, a protected path', () => {
    assert.equal(lib.size('src/report/a.ts and src/api/b.ts').track, 'ADDITIVE');
    assert.match(lib.size('src/report/a.ts and src/api/b.ts').reason, /2 modules named \(api, report\), limit 1/);
    assert.equal(lib.size('Build payments, a new bounded context').track, 'FULL');
    assert.equal(lib.size('Needs a new dependency zod in src/api/v.ts').track, 'ADDITIVE');
    assert.equal(lib.size('Adds a new permission key for src/api/v.ts').track, 'ADDITIVE');
    const guarded = lib.size('Edit src/core/kernel.ts', { protected: ['src/core'] });
    assert.equal(guarded.track, 'ADDITIVE');
    assert.match(guarded.reason, /protected path src\/core\/kernel\.ts/);
    assert.equal(lib.size('src/report/a.ts src/report/b.ts src/report/c.ts src/report/d.ts src/report/e.ts').track, 'ADDITIVE', 'five files is over the SMALL limit');
    assert.equal(lib.size('src/report/a.ts src/report/b.ts src/report/c.ts src/report/d.ts src/report/e.ts', { medium: 6 }).track, 'MEDIUM');
    assert.equal(lib.size('a new migration and a new endpoint in src/report/a.ts', { medium: 6 }).track, 'ADDITIVE', 'two additions');
  });
  test('red: AC-2051e a denial is not a signal; docs-only is SOLO; --solo admits two files; nothing named is the SMALL floor', () => {
    const denied = lib.size('Fix src/report/sum.ts. No new route, without a new dependency.');
    assert.equal(denied.track, 'SMALL');
    assert.deepEqual(denied.additions, []);
    assert.deepEqual(denied.signals, []);
    const docs = lib.size('Update docs/guide.md and test/report.test.ts');
    assert.equal(docs.track, 'SOLO');
    assert.match(docs.reason, /no production source/);
    assert.equal(lib.size('Rename a field in src/report/a.ts', { solo: 2 }).track, 'SOLO');
    assert.equal(lib.size('Rename a field in src/report/a.ts').track, 'SMALL', 'without --solo a source file is SMALL');
    assert.equal(lib.size('Size hint: SOLO\nsrc/report/a.ts').track, 'SMALL', 'rule 1: SOLO named with the feature off and a source file');
    const floor = lib.size('Make the report faster.');
    assert.equal(floor.track, 'SMALL');
    assert.match(floor.reason, /no source file named: the size is a floor; track-check measures the diff/);
  });
  test('red: AC-2051f --brief reads a file, --json carries the reading, a bad call exits 2, the script is in the pipeline group', () => {
    const dir = tmp('size-task-');
    mkdirSync(join(dir, 'runs'), { recursive: true });
    writeFileSync(join(dir, 'runs', 'brief.md'), '> **Human:** `none`\n> **Size hint:** two files in src/report\n\nChange src/report/a.ts and src/report/b.ts.\n');
    const r = sizeTask(dir, ['--brief', 'runs/brief.md', '--json']);
    assert.equal(r.status, 0, r.out);
    const j = JSON.parse(r.stdout);
    assert.equal(j.track, 'SMALL');
    assert.equal(j.human, 'none');
    assert.equal(j.load, 'references/track-small.md');
    assert.deepEqual(j.files, ['src/report/a.ts', 'src/report/b.ts']);
    assert.deepEqual(j.modules, ['report']);
    assert.equal(j.hint, 'two files in src/report');
    assert.equal(sizeTask(dir, []).status, 2);
    assert.equal(sizeTask(dir, ['--brief', 'runs/missing.md']).status, 2);
    assert.equal(sizeTask(dir, ['--text', 'x', '--bogus']).status, 2);
    assert.equal(toolGroups.groupOf('scripts/size-task.mjs'), 'pipeline');
    assert.equal(toolGroups.groupOf('scripts/lib/size-task.cjs'), 'pipeline');
  });
});

describe('REQ-2052 — the smart router skill', () => {
  test('red: AC-2052a the router carries the pipeline skill\'s name and description and stays short', () => {
    const a = frontmatter(ROUTER);
    const b = frontmatter(FULL);
    assert.equal(a.name, 'build-module-pipeline');
    assert.equal(a.description, b.description, 'the router triggers on the same phrases as the full skill');
    // 90 lines and 7 KB since pipeline-smart-4 (AM-29): BRIEF-PATH, the seat sentences and the one-command hand-back
    assert.ok(ROUTER.split('\n').length < 90, `${ROUTER.split('\n').length} lines`);
    assert.ok(Buffer.byteLength(ROUTER) < 7 * 1024, `${Buffer.byteLength(ROUTER)} bytes`);
  });
  test('red: AC-2052b the router sizes first, loads one playbook, and every references/ link resolves', () => {
    assert.match(ROUTER, /scripts\/size-task\.mjs --brief/);
    assert.match(ROUTER, /SIZE: <track> — <reason>/);
    for (const must of ['references/track-small.md', 'references/track-medium.md', 'full-pipeline.md', 'Read one of them, not two', 'The size is a floor', 'REQ-2023', 'REQ-2003']) {
      assert.ok(ROUTER.includes(must), `the router lacks ${must}`);
    }
    const refs = links(ROUTER);
    assert.ok(refs.length >= 4, `only ${refs.length} reference links`);
    // state-template.md installs under references/ from skills/state-template.md (the run cursor)
    assert.deepEqual(refs.filter((f) => !existsSync(join(PACK, 'skills', 'references', f)) && f !== 'state-template.md'), []);
  });
  test('red: AC-2052c the rules that hold at every size are in the router', () => {
    for (const must of ['Every seat runs in the foreground', 'Human: none', 'Track:', 'Phases:', 'Stage files by name', 'One run per session', 'protected path', 'oracle entry', 'at least one seat', 'features.sessionBuilds', 'features.soloTrack']) {
      assert.ok(ROUTER.includes(must), `the router lacks "${must}"`);
    }
  });
});

describe('REQ-2053 — the track playbooks', () => {
  test('red: AC-2053a each playbook carries the steps: the measure, the bite check, the tiers, the report header, the escalation', () => {
    for (const [name, text] of [['track-small.md', SMALL], ['track-medium.md', MEDIUM]]) {
      for (const must of ['track-check.mjs --since <base>', 'bite-check.mjs --since <base>', 'commands.typecheck', 'commands.tiers', 'Track:', 'Phases:', 'full-pipeline.md', 'ESCALATE:', 'WEAK:', 'module-report.template.md']) {
        assert.ok(text.includes(must), `${name} lacks "${must}"`);
      }
      assert.match(text, /one\s+run per\s+session/, `${name} lacks the one-run rule`);
    }
    assert.match(SMALL, /features\.sessionBuilds/);
    assert.match(SMALL, /features\.soloTrack/);
    assert.match(SMALL, /rule 1/);
    assert.match(MEDIUM, /security-auditor/);
    assert.match(MEDIUM, /invariant-auditor/);
    assert.match(MEDIUM, /`standards-auditor` and `vuln-auditor` never run on MEDIUM/);
    assert.match(MEDIUM, /features\.mediumTrack/);
  });
  test('red: AC-2053b the full skill points at both playbooks and names size-task; the sizing reference keeps the reasons', () => {
    assert.match(FULL, /references\/track-small\.md/);
    assert.match(FULL, /references\/track-medium\.md/);
    assert.match(FULL, /size-task\.mjs --brief/);
    assert.match(SMALL, /`sizing\.md`/);
    assert.match(MEDIUM, /`sizing\.md`/);
  });
});

describe('REQ-2054 — unpack --smart', () => {
  test('red: AC-2054a the router is the skill, the full playbook sits beside it, the lock says smart', () => {
    const proj = project();
    const out = ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--smart']));
    assert.match(out, /smart: size first/);
    const skill = at(proj, '.claude/skills/build-module-pipeline/SKILL.md');
    assert.match(skill, /size first \(the smart router\)/);
    assert.equal(frontmatter(skill).name, 'build-module-pipeline');
    const full = at(proj, '.claude/skills/build-module-pipeline/full-pipeline.md');
    assert.doesNotMatch(full, /^---\r?\n/, 'the companion file is not a second skill');
    assert.match(full, /^## Run it$/m);
    assert.match(full, /^## Finish \(close-out/m);
    assert.ok(has(proj, '.claude/skills/build-module-pipeline/references/track-small.md'));
    assert.ok(has(proj, '.claude/skills/build-module-pipeline/references/track-medium.md'));
    assert.equal(lock(proj).install.smart, true);
    assert.ok(lock(proj).files['.claude/skills/build-module-pipeline/full-pipeline.md'], 'the companion file is kit-owned');
    for (const f of links(skill)) assert.ok(has(proj, `.claude/skills/build-module-pipeline/references/${f}`), `references/${f} is not installed`);
  });
  test('red: AC-2054b upgrade repeats the smart install; upgrade --no-smart --force returns the full skill', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--smart']));
    const up = ok(cli(proj, ['upgrade', '--tool', 'claude-code']));
    assert.match(up, /smart: size first/);
    assert.match(at(proj, '.claude/skills/build-module-pipeline/SKILL.md'), /size first \(the smart router\)/);
    assert.equal(lock(proj).install.smart, true);
    const back = ok(cli(proj, ['upgrade', '--tool', 'claude-code', '--no-smart', '--force']));
    assert.doesNotMatch(back, /smart: size first/);
    assert.match(at(proj, '.claude/skills/build-module-pipeline/SKILL.md'), /^## Run it$/m);
    assert.equal(lock(proj).install.smart, false);
    assert.match(back, /full-pipeline\.md/, 'the companion file is reported as stale');
  });
  test('red: AC-2054c the dotBuilder layout: the router playbook and full-pipeline.md beside it', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'generic', '--smart']));
    assert.match(at(proj, '.builder/playbooks/build-module-pipeline.md'), /size first \(the smart router\)/);
    assert.match(at(proj, '.builder/playbooks/full-pipeline.md'), /^## Run it$/m);
    assert.ok(has(proj, '.builder/playbooks/references/track-small.md'));
  });
  test('red: AC-2054d --smart with --tools pipeline and with --lean installs; --no-smart has no companion file (the default is smart since REQ-2071)', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code,generic', '--smart', '--lean', '--tools', 'pipeline']));
    assert.ok(has(proj, '.claude/skills/build-module-pipeline/full-pipeline.md'));
    assert.ok(has(proj, '.builder/playbooks/full-pipeline.md'));
    assert.equal(toolGroups.groupOf('.claude/skills/build-module-pipeline/full-pipeline.md'), 'pipeline');
    assert.equal(toolGroups.groupOf('.builder/playbooks/full-pipeline.md'), 'pipeline');
    const plain = project();
    ok(cli(plain, ['unpack', '--assurance', '--tool', 'claude-code', '--no-smart']));
    assert.equal(has(plain, '.claude/skills/build-module-pipeline/full-pipeline.md'), false);
    assert.equal(lock(plain).install.smart, false);
    assert.match(at(plain, '.claude/skills/build-module-pipeline/SKILL.md'), /^## Run it$/m);
  });
});

describe('REQ-2055 — prefix-check on a smart install', () => {
  test('red: AC-2055a the prefix is the pointer block and the router; the full playbook is loaded on demand', () => {
    const smart = project();
    ok(cli(smart, ['unpack', '--assurance', '--tool', 'claude-code', '--smart', '--lean']));
    const j = prefix.measure({ root: smart, tool: 'claude-code' });
    assert.equal(j.ok, true);
    assert.equal(j.smart, true);
    assert.ok(j.prefixBytes < 8 * 1024, `smart prefix ${j.prefixBytes} bytes`);
    assert.ok(j.groups.references.files.some((f) => f.path.endsWith('/full-pipeline.md')), 'the companion file counts as loaded on demand');
    assert.ok(j.groups.references.files.some((f) => f.path.endsWith('/track-small.md')));
    assert.match(prefix.render(j).join('\n'), /^smart: the skill is the router/m);
    const full = project();
    ok(cli(full, ['unpack', '--assurance', '--tool', 'claude-code', '--lean', '--no-smart']));
    const k = prefix.measure({ root: full, tool: 'claude-code' });
    assert.equal(k.smart, false);
    assert.ok(k.prefixBytes > 4 * j.prefixBytes, `full ${k.prefixBytes} against smart ${j.prefixBytes}`);
    assert.doesNotMatch(prefix.render(k).join('\n'), /^smart:/m);
  });
});
