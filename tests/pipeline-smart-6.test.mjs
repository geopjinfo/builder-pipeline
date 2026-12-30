/**
 * REQ-2071 to REQ-2073 — the smart install is the default (specs/pipeline-smart-6.spec.md): the unpack default and
 * --no-smart, the four keys on, the report gate's second-stop row reading and the playbook texts.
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
const report = require('../hooks/claude-code/report-gate.cjs');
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
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
const project = () => {
  const proj = tmp('kit-smart6-');
  copyKit(join(proj, 'builder'));
  return proj;
};
const cli = (proj, args) => sh(proj, process.execPath, ['builder/cli.js', ...args]);
const ok = (r) => { assert.equal(r.status, 0, r.out); return r.out; };
const has = (proj, rel) => existsSync(join(proj, ...rel.split('/')));
const at = (proj, rel) => readFileSync(join(proj, ...rel.split('/')), 'utf8');
const lock = (proj) => JSON.parse(readFileSync(join(proj, 'builder.lock.json'), 'utf8'));

describe('REQ-2071 — unpack installs the smart layout by default', () => {
  test('red: AC-2071a the router is the pipeline skill, the companion file beside it, the lock says smart', () => {
    const proj = project();
    const out = ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code']));
    assert.match(out, /^smart: size first/m);
    assert.match(at(proj, '.claude/skills/build-module-pipeline/SKILL.md'), /size first \(the smart router\)/);
    assert.ok(has(proj, '.claude/skills/build-module-pipeline/full-pipeline.md'));
    assert.ok(has(proj, '.claude/skills/build-module-pipeline/references/track-fix.md'));
    assert.equal(lock(proj).install.smart, true);
  });
  test('red: AC-2071b --no-smart installs the full skill as the pipeline skill, no companion file', () => {
    const proj = project();
    const out = ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--no-smart']));
    assert.match(out, /^smart: off \(--no-smart\)/m);
    assert.doesNotMatch(out, /^smart: size first/m);
    assert.match(at(proj, '.claude/skills/build-module-pipeline/SKILL.md'), /^## Run it$/m);
    assert.equal(has(proj, '.claude/skills/build-module-pipeline/full-pipeline.md'), false);
    assert.equal(lock(proj).install.smart, false);
  });
  test('red: AC-2071c upgrade repeats a full-skill lock; upgrade --smart --force switches to the router', () => {
    const proj = project();
    ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code', '--no-smart']));
    const up = ok(cli(proj, ['upgrade', '--tool', 'claude-code']));
    assert.match(up, /^smart: off/m);
    assert.match(at(proj, '.claude/skills/build-module-pipeline/SKILL.md'), /^## Run it$/m);
    assert.equal(lock(proj).install.smart, false);
    const smart = ok(cli(proj, ['upgrade', '--tool', 'claude-code', '--smart', '--force']));
    assert.match(smart, /^smart: size first/m);
    assert.match(at(proj, '.claude/skills/build-module-pipeline/SKILL.md'), /size first \(the smart router\)/);
    assert.equal(lock(proj).install.smart, true);
  });
});

describe('REQ-2072 — the four keys are on by default; hooks stay copied, never armed', () => {
  test('red: AC-2072a the registry and the template read on, the other defaults unchanged', () => {
    const f = profile.FEATURES;
    assert.deepEqual(f.foregroundGuard.defaults, { state: 'on', openHours: 12, scope: 'run' });
    assert.deepEqual(f.taskCapture.defaults, { state: 'on' });
    assert.deepEqual(f.handbackGate.defaults, { state: 'on', seats: ['module-builder'], refuseWeak: true });
    assert.deepEqual(f.reportGate.defaults, { state: 'on', openHours: 12, scope: 'run' });
    const t = read('PIPELINE_PROFILE.template.md');
    assert.match(t, /"foregroundGuard":\s*\{ "state": "on", "openHours": 12, "scope": "run" \}/);
    assert.match(t, /"taskCapture":\s*\{ "state": "on" \}/);
    assert.match(t, /"handbackGate":\s*\{ "state": "on", "seats": \["module-builder"\], "refuseWeak": true \}/);
    assert.match(t, /"reportGate":\s*\{ "state": "on", "openHours": 12, "scope": "run" \}/);
    // the keys the measurement did not carry stay experimental-off (§29)
    assert.equal(f.sessionBuilds.defaults.state, 'experimental-off');
    assert.equal(f.explorers.defaults.state, 'experimental-off');
  });
  test('red: AC-2072b the Claude Code install names the four keys and the settings block, and writes no settings file', () => {
    const proj = project();
    const out = ok(cli(proj, ['unpack', '--assurance', '--tool', 'claude-code']));
    assert.match(out, /^hooks: foregroundGuard, taskCapture, handbackGate and reportGate are on in §16; merge the Settings block of adapters\/claude-code\.md/m);
    assert.equal(has(proj, '.claude/settings.json'), false, 'hooks are copied, never armed (rule 10)');
    assert.ok(has(proj, '.claude/hooks/report-gate.cjs'));
    const generic = project();
    assert.doesNotMatch(ok(cli(generic, ['unpack', '--assurance', '--tool', 'generic'])), /^hooks: foregroundGuard/m, 'the note is for the tool with hooks');
  });
});

describe('REQ-2073 — a refused verdict without its row is held on the second stop too, at most twice', () => {
  const header = 'Track: FIX — 2 enumerated findings\nPhases: 0.5 run · 2 run (1 builder dispatch) · 7 run\n';
  const settings = { features: { reportGate: { state: 'on', scope: 'run' } }, paths: { runs: '.pipeline' } };
  const stop = (message, extra = {}) => ({ hook_event_name: 'Stop', stop_hook_active: true, last_assistant_message: message, ...extra });
  const run = (verdict) => {
    const root = tmp('kit-smart6-gate-');
    mkdirSync(join(root, '.pipeline', 'k'), { recursive: true });
    writeFileSync(join(root, '.pipeline', 'k', 'handback.json'), JSON.stringify({ verdict, reasons: verdict === 'refused' ? ['weak case'] : [] }));
    return root;
  };
  const prose = `${header}HANDBACK: refused (2 weak cases)\n\nVerdict: CHANGES-REQUIRED. A human needs to accept the two weak tests as regression guards or rewrite them.`;
  test('red: AC-2073a blocked twice with the row shape in the reason, then passes; the counter file reads 2', () => {
    const root = run('refused');
    const r1 = report.decide(stop(prose), settings, { root });
    assert.equal(r1.block, true);
    assert.match(r1.reason, /Needs a human/);
    assert.match(r1.reason, /REQ-2073/);
    assert.match(r1.reason, /\| Needs a human \| <reason> \|/);
    assert.match(r1.reason, /prose/);
    const r2 = report.decide(stop(prose), settings, { root });
    assert.equal(r2.block, true);
    const r3 = report.decide(stop(prose), settings, { root });
    assert.deepEqual(r3, { block: false }, 'past ROW_BLOCKS the stop passes');
    assert.equal(JSON.parse(readFileSync(join(root, '.pipeline', 'k', 'report-gate.json'), 'utf8')).rowBlocks, 2);
    assert.equal(report.ROW_BLOCKS, 2);
    // the first stop still names the shape
    const first = report.decide({ ...stop(prose), stop_hook_active: false }, settings, { root });
    assert.equal(first.block, true);
    assert.match(first.reason, /\| Needs a human \| <reason> \|/);
  });
  test('red: AC-2073b the row present: passes on the second stop, no counter written', () => {
    const root = run('refused');
    const r = report.decide(stop(`${header}HANDBACK: refused (2 weak cases)\n\n| Needs a human | the two weak cases in test/x.test.ts stay |\n\nVerdict: CHANGES-REQUIRED.`), settings, { root });
    assert.deepEqual(r, { block: false });
    const line = report.decide(stop(`${header}HANDBACK: refused (2 weak cases)\nNeeds a human: the two weak cases stay.`), settings, { root });
    assert.deepEqual(line, { block: false });
    assert.equal(existsSync(join(root, '.pipeline', 'k', 'report-gate.json')), false);
    assert.equal(report.refusedWithoutRow(join(root, '.pipeline', 'k'), prose), true);
    assert.equal(report.refusedWithoutRow(join(root, '.pipeline', 'k'), `${prose}\nNeeds a human: x`), false);
  });
  test('red: AC-2073c a clean verdict, no hand-back file, or the key off: passes on the second stop', () => {
    assert.deepEqual(report.decide(stop(`${header}HANDBACK: clean`), settings, { root: run('clean') }), { block: false });
    const bare = tmp('kit-smart6-bare-');
    mkdirSync(join(bare, '.pipeline', 'k'), { recursive: true });
    writeFileSync(join(bare, '.pipeline', 'k', 'state.md'), 'Now: phase 7\n');
    assert.deepEqual(report.decide(stop(prose), settings, { root: bare }), { block: false });
    assert.equal(report.refusedWithoutRow(join(bare, '.pipeline', 'k'), prose), false);
    const off = { features: { reportGate: { state: 'experimental-off', scope: 'run' } }, paths: { runs: '.pipeline' } };
    assert.deepEqual(report.decide(stop(prose), off, { root: run('refused') }), { block: false });
    // a running seat still blocks ahead of the row reading
    const seat = report.decide(stop(prose, { background_tasks: [{ id: 'a', type: 'subagent', status: 'running', agent_type: 'module-builder' }] }), settings, { root: run('refused') });
    assert.match(seat.reason, /REQ-2034/);
  });
  test('red: AC-2073d the router, the full skill and the FIX and ADDITIVE playbooks say the row is literal; the caps hold', () => {
    const router = read('skills/smart/build-module-pipeline.md');
    assert.match(router, /literal `Needs a human` row/);
    assert.ok(router.split('\n').length < 90 && Buffer.byteLength(router) < 7168, `router ${router.split('\n').length} lines, ${Buffer.byteLength(router)} bytes`);
    assert.match(read('skills/build-module-pipeline.md'), /literal `Needs a human` row \(the three words, not prose\)/);
    for (const p of ['skills/references/track-fix.md', 'skills/references/track-additive.md']) {
      const t = read(p);
      assert.match(t, /literal `Needs a human` row per reason that stays/, p);
      assert.ok(Buffer.byteLength(t) < 10240, `${p} ${Buffer.byteLength(t)} bytes`);
    }
    assert.match(read('FEATURES.md'), /REQ-2073/);
    assert.match(read('GUIDE.md'), /the assurance mode's default since 27 December 2026/);
  });
});
