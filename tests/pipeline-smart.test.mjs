/**
 * REQ-2051 and REQ-2053 — size-task (the sizer) and the track playbooks (specs/pipeline-smart.spec.md). REQ-2052,
 * REQ-2054 and REQ-2055 (the router install) were closed by REQ-2065 (specs/pipeline-smart-4.spec.md); EXPERIMENTS §31.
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
const ok = (r) => { assert.equal(r.status, 0, r.out); return r.out; };
const has = (proj, rel) => existsSync(join(proj, ...rel.split('/')));
const at = (proj, rel) => readFileSync(join(proj, ...rel.split('/')), 'utf8');
const sizeTask = (cwd, args) => sh(cwd, process.execPath, [join(PACK, 'scripts', 'size-task.mjs'), ...args]);

const FULL = read('skills/build-module-pipeline.md');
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
    assert.match(r.stdout, /^load: references\/track-additive\.md$/m); // REQ-2063: ADDITIVE has its own playbook
    assert.equal(lib.size('Track: FULL').track, 'FULL');
    assert.equal(lib.size('Track: FULL').load, 'the pipeline skill'); // REQ-2065: FULL stays in the skill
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

describe('REQ-2053 — the track playbooks', () => {
  test('red: AC-2053a each playbook carries the steps: the measure, the bite check, the tiers, the report header, the escalation', () => {
    for (const [name, text] of [['track-small.md', SMALL], ['track-medium.md', MEDIUM]]) {
      for (const must of ['track-check.mjs --since <base>', 'bite-check.mjs --since <base>', 'commands.typecheck', 'commands.tiers', 'Track:', 'Phases:', 'the pipeline skill', 'ESCALATE:', 'WEAK:', 'module-report.template.md']) {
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
