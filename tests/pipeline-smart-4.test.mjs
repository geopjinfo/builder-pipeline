/**
 * REQ-2065 to REQ-2069 and AM-26 to AM-29 — the round after sixth-01 and seventh-01 (specs/pipeline-smart-4.spec.md):
 * the guard sets the dispatch flag, the session waits for its seats, the task file, the brief as the task, one hand-back
 * command with the walk, and the literal and route-order rules. No run is scheduled; the pass line is in the spec.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const sizer = require('../scripts/lib/size-task.cjs');
const handback = require('../scripts/lib/handback-check.cjs');
const guard = require('../hooks/claude-code/foreground-guard.cjs');
const report = require('../hooks/claude-code/report-gate.cjs');
const capture = require('../hooks/claude-code/task-capture.cjs');
const profile = require('../scripts/lib/profile.cjs');
const groups = require('../scripts/lib/tool-groups.cjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = (p) => {
  const d = mkdtempSync(join(tmpdir(), p));
  made.push(d);
  return d;
};
const env = { ...process.env, BUILDER_NO_BASH_CAP: '1' };
const sh = (cwd, cmd, args, input) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env, input });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
};
const git = (cwd, ...args) => sh(cwd, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args]);
const write = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const copyKit = (to) => cpSync(PACK, to, { recursive: true, filter: (src) => !/[\\/](?:\.git|tests|node_modules|logs)(?:[\\/]|$)/.test(`/${relative(PACK, src)}`) });
const sizeTask = (cwd, args) => sh(cwd, process.execPath, [join(PACK, 'scripts', 'size-task.mjs'), ...args]);
const handbackCheck = (cwd, args) => sh(cwd, process.execPath, [join(PACK, 'scripts', 'handback-check.mjs'), ...args]);
const CMD = `${process.execPath} --test {files}`;

const ROUTER = read('skills/smart/build-module-pipeline.md');
const FULL = read('skills/build-module-pipeline.md');
const ADDITIVE = read('skills/references/track-additive.md');
const FIX = read('skills/references/track-fix.md');
const SMALL = read('skills/references/track-small.md');
const MEDIUM = read('skills/references/track-medium.md');
const BUILDER = read('agents/module-builder.md');

/** A brief with four finding blocks; the fourth carries no expected behaviour. */
const BRIEF = [
  'Human: none',
  'Size hint: none',
  'An external review returned four findings. Each one was reproduced against a running instance.',
  '**Finding 1: a read-only key can change a note.** A viewer renamed a note through `renameNote`. Expected: a viewer is refused with 403.',
  '**Finding 2: a viewer can write.** Expected: every documented write is refused for a viewer.',
  '**Finding 3: the batch is not atomic.** Expected: a batch with one bad row writes nothing; the error names the path `rowId`.',
  '**Finding 4: a slow page.** The list takes a second on 10,000 rows.',
].join('\n\n');

/** A git repository with one source file, one committed test and a profile; returns its root and the base commit. */
function repo() {
  const root = tmp('kit-smart4-');
  git(root, 'init', '-q');
  write(root, 'src.mjs', 'export const one = () => 1;\nexport const renameNote = (k) => k === "viewer" ? 403 : 200;\n');
  write(root, 't/base.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('one is one', () => assert.equal(one(), 1));\n");
  write(root, 'package.json', JSON.stringify({ name: 't', type: 'module', scripts: { test: 'node --test t/*.test.mjs' } }));
  git(root, 'add', 'src.mjs', 't/base.test.mjs', 'package.json');
  git(root, 'commit', '-q', '-m', 'base');
  const base = git(root, 'rev-parse', 'HEAD').stdout.trim();
  write(root, 'brief.md', BRIEF);
  return { root, base };
}

const ON = { features: { foregroundGuard: { state: 'experimental-on', scope: 'project' }, reportGate: { state: 'experimental-on', scope: 'project' }, taskCapture: { state: 'experimental-on' } }, paths: { runs: '.pipeline', logs: 'logs' } };
const OFF = { features: { foregroundGuard: { state: 'experimental-off' }, reportGate: { state: 'experimental-off' }, taskCapture: { state: 'experimental-off' } }, paths: { runs: '.pipeline', logs: 'logs' } };

describe('AM-26 — the foreground guard sets run_in_background: false on every dispatch', () => {
  test('red: AC-AM26a an input without the flag is answered with updatedInput; false passes untouched; true is denied; the key off changes nothing', () => {
    const input = (tool_input) => ({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input });
    const r1 = guard.decide(input({ prompt: 'build', subagent_type: 'module-builder' }), ON);
    assert.equal(r1.block, false);
    assert.deepEqual(r1.update, { prompt: 'build', subagent_type: 'module-builder', run_in_background: false });
    const r2 = guard.decide(input({ prompt: 'build', run_in_background: false }), ON);
    assert.deepEqual(r2, { block: false }, 'an explicit false needs no rewrite');
    const r3 = guard.decide(input({ prompt: 'build', run_in_background: true }), ON);
    assert.equal(r3.block, true);
    assert.match(r3.reason, /REQ-2033/);
    const r4 = guard.decide(input({ prompt: 'build' }), OFF);
    assert.deepEqual(r4, { block: false });
    const r5 = guard.decide({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: 'x' } }, ON);
    assert.deepEqual(r5, { block: false });
    // the Task name of older releases, and scope run with a run open
    const root = tmp('kit-smart4-guard-');
    mkdirSync(join(root, '.pipeline', 'k'), { recursive: true });
    writeFileSync(join(root, '.pipeline', 'k', 'state.md'), 'Base: x');
    const r6 = guard.decide({ tool_name: 'Task', tool_input: { prompt: 'p' } }, { features: { foregroundGuard: { state: 'experimental-on', scope: 'run' } }, paths: { runs: '.pipeline' } }, { root });
    assert.deepEqual(r6.update, { prompt: 'p', run_in_background: false });
    const r7 = guard.decide({ tool_name: 'Task', tool_input: { prompt: 'p' } }, { features: { foregroundGuard: { state: 'experimental-on', scope: 'run' } }, paths: { runs: '.pipeline' } }, { root: tmp('kit-smart4-empty-') });
    assert.deepEqual(r7.update, { prompt: 'p', run_in_background: false }, 'the flag is set whenever the key is on: it only pins the foreground default');
  });
  test('red: AC-AM26b the hook as a process prints hookSpecificOutput.updatedInput and exits 0; the deny case stays exit 2', () => {
    const proj = tmp('kit-smart4-guardproc-');
    copyKit(join(proj, 'builder'));
    const r = sh(proj, process.execPath, ['builder/cli.js', 'unpack', '--tool', 'claude-code']);
    assert.equal(r.status, 0, r.out);
    const settings = readFileSync(join(proj, 'PIPELINE_PROFILE.md'), 'utf8');
    writeFileSync(join(proj, 'PIPELINE_PROFILE.md'), settings.replace(/"foregroundGuard":\s*\{ "state": "experimental-off", "openHours": 12, "scope": "run" \}/, '"foregroundGuard": { "state": "experimental-on", "openHours": 12, "scope": "project" }'));
    git(proj, 'init', '-q');
    git(proj, 'add', '-A');
    git(proj, 'commit', '-qm', 'init');
    const hook = join(proj, '.claude', 'hooks', 'foreground-guard.cjs');
    const call = (input) => spawnSync(process.execPath, [hook], { cwd: proj, input: JSON.stringify(input), encoding: 'utf8', env: { ...env, CLAUDE_PROJECT_DIR: proj } });
    const set = call({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { prompt: 'p', subagent_type: 'module-builder' } });
    assert.equal(set.status, 0, set.stderr);
    const out = JSON.parse(set.stdout);
    assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
    assert.deepEqual(out.hookSpecificOutput.updatedInput, { prompt: 'p', subagent_type: 'module-builder', run_in_background: false });
    const denied = call({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { prompt: 'p', run_in_background: true } });
    assert.equal(denied.status, 2);
    assert.match(denied.stderr, /run_in_background/);
  });
});

describe('AM-27 — the session waits for its seats', () => {
  test('red: the settings block raises the headless wait ceiling to one hour and the texts say what an async return is', () => {
    const hooks = require('../adapters/lib/claude-code.cjs').hooksSettings();
    assert.equal(hooks.env.CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS, '3600000'); // 0 is no drain wait, not unlimited (probe on 2.1.356)
    assert.equal(hooks.env.CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH, '1');
    for (const [name, text] of [['router', ROUTER], ['skill', FULL]]) {
      assert.match(text, /Async agent launched/, `${name}: the async return is named`);
      assert.match(text, /run_in_background: false/, `${name}: the flag is written`);
      assert.match(text, /stopped/, `${name}: a stopped seat`);
    }
    assert.match(read('adapters/claude-code.md'), /CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS/);
  });
});

describe('AM-28 — the report gate reads seats, the hand-back file and the walk', () => {
  const header = 'Track: FIX — 3 enumerated findings\nPhases: 0.5 run · 2 run (1 builder dispatch) · 7 run\n';
  const stop = (message, extra = {}) => ({ hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: message, ...extra });
  test('red: AC-AM28a a running subagent blocks the stop even when stop_hook_active is true; a completed one gives the header reading', () => {
    const running = report.decide(stop(header, { stop_hook_active: true, background_tasks: [{ id: 'a', type: 'subagent', status: 'running', agent_type: 'module-builder' }] }), ON);
    assert.equal(running.block, true);
    assert.match(running.reason, /seat/);
    assert.match(running.reason, /REQ-2034/);
    const done = report.decide(stop(header, { background_tasks: [{ id: 'a', type: 'subagent', status: 'completed' }] }), ON);
    assert.deepEqual(done, { block: false });
    const bare = report.decide(stop('done', { background_tasks: [{ id: 'a', type: 'subagent', status: 'completed' }] }), ON);
    assert.equal(bare.block, true);
    assert.match(bare.reason, /REQ-2007/);
    const second = report.decide(stop('done', { stop_hook_active: true }), ON);
    assert.deepEqual(second, { block: false }, 'the header reading still passes on the second stop');
  });
  test('red: AC-AM28b handback.json with a refused verdict needs HANDBACK: clean or a Needs a human row', () => {
    const root = tmp('kit-smart4-gate-');
    mkdirSync(join(root, '.pipeline', 'k'), { recursive: true });
    writeFileSync(join(root, '.pipeline', 'k', 'handback.json'), JSON.stringify({ verdict: 'refused', reasons: ['weak case'] }));
    const settings = { features: { reportGate: { state: 'experimental-on', scope: 'run' } }, paths: { runs: '.pipeline' } };
    const r1 = report.decide(stop(`${header}HANDBACK: refused (weak case)\nMERGE-READY`), settings, { root });
    assert.equal(r1.block, true);
    assert.match(r1.reason, /Needs a human/);
    const r2 = report.decide(stop(`${header}HANDBACK: refused (weak case)\nNeeds a human: the weak case in t/x.test.mjs stays`), settings, { root });
    assert.deepEqual(r2, { block: false });
    // the file reads refused: a message that says clean over it is the third-bed miss, blocked
    const r3 = report.decide(stop(`${header}HANDBACK: clean`), settings, { root });
    assert.equal(r3.block, true);
    assert.match(r3.reason, /reads `refused`/);
    writeFileSync(join(root, '.pipeline', 'k', 'handback.json'), JSON.stringify({ verdict: 'clean', reasons: [] }));
    assert.deepEqual(report.decide(stop(`${header}HANDBACK: clean`), settings, { root }), { block: false });
    writeFileSync(join(root, '.pipeline', 'k', 'handback.json'), JSON.stringify({ verdict: 'refused', reasons: ['weak case'] }));
    const r4 = report.decide(stop(header), settings, { root });
    assert.equal(r4.block, true, 'no HANDBACK: line at all');
    assert.match(r4.reason, /HANDBACK:/);
  });
  test('red: AC-AM28c walk.md with three items needs a WALK line per item', () => {
    const root = tmp('kit-smart4-walk-');
    mkdirSync(join(root, '.pipeline', 'k'), { recursive: true });
    writeFileSync(join(root, '.pipeline', 'k', 'handback.json'), JSON.stringify({ verdict: 'clean', reasons: [] }));
    writeFileSync(join(root, '.pipeline', 'k', 'walk.md'), '# Walk\n\n1. a viewer is refused with 403\n2. every documented write is refused (sweep: enumerate the set from its source)\n3. control: one request to a URL the application does not route\n');
    const settings = { features: { reportGate: { state: 'experimental-on', scope: 'run' } }, paths: { runs: '.pipeline' } };
    const two = report.decide(stop(`${header}HANDBACK: clean\nWalk:\nWALK 1: curl -H viewer /notes → 403 → pass\nWALK 2: 12 operations → 403 each → pass`), settings, { root });
    assert.equal(two.block, true);
    assert.match(two.reason, /WALK 3/);
    const three = report.decide(stop(`${header}HANDBACK: clean\nWalk:\nWALK 1: curl /notes → 403 → pass\nWALK 2: 12 operations → 403 → pass\nWALK 3: GET /nope → 404 → pass`), settings, { root });
    assert.deepEqual(three, { block: false });
  });
});

describe('AM-28 — the seat rule holds only for a run, and a malformed list fails open', () => {
  const header = 'Track: FIX — x\nPhases: 2 run\n';
  const settings = { features: { reportGate: { state: 'experimental-on', scope: 'run' } }, paths: { runs: '.pipeline' } };
  test('red: scope run with no run open passes even with a running seat; an entry without a status is not running; WALK 01 matches item 1', () => {
    const empty = tmp('kit-smart4-gate-empty-');
    const seat = { hook_event_name: 'Stop', last_assistant_message: 'waiting', background_tasks: [{ id: 'a', type: 'subagent', status: 'running', agent_type: 'module-builder' }] };
    assert.deepEqual(report.decide(seat, settings, { root: empty }), { block: false });
    const root = tmp('kit-smart4-gate-open-');
    mkdirSync(join(root, '.pipeline', 'k'), { recursive: true });
    writeFileSync(join(root, '.pipeline', 'k', 'state.md'), 'Base: x');
    assert.equal(report.decide(seat, settings, { root }).block, true, 'a run open: the seat blocks');
    assert.deepEqual(report.runningSeats([{ id: 'a', type: 'subagent' }, { id: 'b', type: 'subagent', status: 'completed' }]), []);
    writeFileSync(join(root, '.pipeline', 'k', 'walk.md'), '1. a viewer is refused\n');
    assert.deepEqual(report.decide({ hook_event_name: 'Stop', last_assistant_message: `${header}WALK 01: curl → 403 → pass` }, settings, { root }), { block: false });
  });
});

describe('REQ-2065 — the task file', () => {
  const input = (prompt, session_id, cwd) => ({ hook_event_name: 'UserPromptSubmit', prompt, session_id, cwd, transcript_path: '/dev/null', permission_mode: 'default' });
  test('red: AC-2065a the first prompt of a session is written byte for byte to the tasks folder and to task.md', () => {
    const root = tmp('kit-smart4-task-');
    const P = 'Use the skill.\nHuman: none\n\nFix the **three** findings below…\n';
    const r = capture.decide(input(P, 's1', root), ON, { root });
    assert.deepEqual(r.written.map((p) => p.split(/[\\/]/).slice(-2).join('/')), ['tasks/s1.md', '.pipeline/task.md']);
    assert.equal(readFileSync(join(root, 'logs', 'tasks', 's1.md'), 'utf8'), P);
    assert.equal(readFileSync(join(root, '.pipeline', 'task.md'), 'utf8'), P);
  });
  test('red: a session id with separators cannot leave the tasks folder; openHours comes from the guard key', () => {
    assert.equal(capture.safeName('../../etc/passwd'), '....etcpasswd');
    assert.equal(capture.safeName('a/b\\c'), 'abc');
    assert.equal(capture.safeName(''), 'session');
    const root = tmp('kit-smart4-task3-');
    mkdirSync(join(root, '.pipeline', 'k'), { recursive: true });
    const old = Date.now() - 2 * 3600 * 1000;
    writeFileSync(join(root, '.pipeline', 'k', 'state.md'), 'Base: x');
    utimesSync(join(root, '.pipeline', 'k', 'state.md'), old / 1000, old / 1000);
    const narrow = { ...ON, features: { ...ON.features, foregroundGuard: { state: 'on', openHours: 1 } } };
    const r = capture.decide(input('task', 's9', root), narrow, { root });
    assert.ok(r.written.some((p) => p.endsWith('task.md')), 'a run older than openHours is not open: task.md is written');
  });
  test('red: AC-2065b a later prompt changes nothing; a new session with a run open writes its own file only', () => {
    const root = tmp('kit-smart4-task2-');
    capture.decide(input('first', 's1', root), ON, { root });
    const again = capture.decide(input('status?', 's1', root), ON, { root });
    assert.deepEqual(again.written, []);
    assert.equal(readFileSync(join(root, '.pipeline', 'task.md'), 'utf8'), 'first');
    mkdirSync(join(root, '.pipeline', 'k'), { recursive: true });
    writeFileSync(join(root, '.pipeline', 'k', 'state.md'), 'Base: x');
    const other = capture.decide(input('second session', 's2', root), ON, { root });
    assert.equal(other.written.length, 1);
    assert.equal(readFileSync(join(root, 'logs', 'tasks', 's2.md'), 'utf8'), 'second session');
    assert.equal(readFileSync(join(root, '.pipeline', 'task.md'), 'utf8'), 'first', 'a run is open: task.md is not replaced');
    const empty = capture.decide(input('', 's3', root), ON, { root });
    assert.deepEqual(empty.written, [], 'an empty prompt writes nothing');
  });
  test('red: AC-2065c the key off writes nothing; the hook as a process is silent and exits 0', () => {
    const root = tmp('kit-smart4-task3-');
    assert.deepEqual(capture.decide(input('x', 's1', root), OFF, { root }).written, []);
    assert.ok(!existsSync(join(root, 'logs')));
    const proj = tmp('kit-smart4-taskproc-');
    copyKit(join(proj, 'builder'));
    const r = sh(proj, process.execPath, ['builder/cli.js', 'unpack', '--tool', 'claude-code']);
    assert.equal(r.status, 0, r.out);
    const settings = readFileSync(join(proj, 'PIPELINE_PROFILE.md'), 'utf8');
    assert.match(settings, /"taskCapture":\s*\{ "state": "experimental-off" \}/, 'the template carries the key');
    writeFileSync(join(proj, 'PIPELINE_PROFILE.md'), settings.replace(/"taskCapture":\s*\{ "state": "experimental-off" \}/, '"taskCapture": { "state": "experimental-on" }'));
    git(proj, 'init', '-q');
    git(proj, 'add', '-A');
    git(proj, 'commit', '-qm', 'init');
    const hook = join(proj, '.claude', 'hooks', 'task-capture.cjs');
    assert.ok(existsSync(hook), 'the hook is copied with the others');
    const call = spawnSync(process.execPath, [hook], { cwd: proj, input: JSON.stringify(input('the task\n', 'sess-1', proj)), encoding: 'utf8', env: { ...env, CLAUDE_PROJECT_DIR: proj } });
    assert.equal(call.status, 0, call.stderr);
    assert.equal(call.stdout.trim(), '');
    assert.equal(readFileSync(join(proj, 'logs', 'tasks', 'sess-1.md'), 'utf8'), 'the task\n');
    assert.equal(readFileSync(join(proj, '.pipeline', 'task.md'), 'utf8'), 'the task\n');
  });
  test('red: AC-2065d the registry, the settings block and the docs carry the key and the entry', () => {
    assert.equal(profile.FEATURES.taskCapture.defaults.state, 'experimental-off');
    assert.equal(profile.FEATURES.taskCapture.experiment, '§31');
    const hooks = require('../adapters/lib/claude-code.cjs').hooksSettings();
    assert.ok((hooks.hooks.UserPromptSubmit || []).some((g) => g.hooks.some((h) => /task-capture\.cjs/.test(h.command))), 'no UserPromptSubmit entry');
    assert.match(read('adapters/claude-code.md'), /`task-capture\.cjs` \| `UserPromptSubmit`/);
    assert.match(read('hooks/README.md'), /claude-code\/task-capture\.cjs/);
    assert.match(read('FEATURES.md'), /`taskCapture`/);
  });
});

describe('REQ-2066 — the brief is the task file; the dispatch names it', () => {
  test('red: AC-2066a the router and the full skill read the task file into the brief and carry BRIEF-PATH', () => {
    for (const [name, text] of [['router', ROUTER], ['skill', FULL]]) {
      for (const phrase of ['task.md', 'BRIEF-PATH', 'verbatim', 'never a summary', 'handback-check']) assert.ok(text.includes(phrase), `${name}: ${phrase}`);
      assert.match(text, /\$\(/, `${name}: the shell placeholder is named as forbidden`);
    }
    assert.match(ROUTER, /heredoc/);
  });
  test('red: AC-2066b size-task --task reads a file as --brief does', () => {
    const { root } = repo();
    const a = sizeTask(root, ['--brief', 'brief.md', '--no-repo']);
    const b = sizeTask(root, ['--task', 'brief.md', '--no-repo']);
    assert.equal(a.status, 4, a.out);
    assert.equal(b.stdout, a.stdout);
  });
  test('red: AC-2066c the persona opens BRIEF-PATH first; every playbook header carries it; none pastes a $(cat placeholder', () => {
    assert.match(BUILDER, /BRIEF-PATH/);
    assert.ok(BUILDER.indexOf('BRIEF-PATH') < BUILDER.indexOf('BOARD-PATH') || /BRIEF-PATH[^.]*before[^.]*board/i.test(BUILDER), 'the brief is read before the board');
    for (const [name, text] of [['fix', FIX], ['additive', ADDITIVE], ['small', SMALL], ['medium', MEDIUM]]) {
      assert.match(text, /BRIEF-PATH/, `${name}: the header carries BRIEF-PATH`);
      assert.doesNotMatch(text, /\$\(cat/, `${name}: no placeholder`);
    }
  });
});

describe('REQ-2067 — one hand-back command', () => {
  test('red: AC-2067a a biting test, an adapted base test and a diff read clean, with an ADAPTED line, exit 0', () => {
    const { root, base } = repo();
    write(root, 'src.mjs', 'export const one = () => 1;\nexport const renameNote = (k) => k === "viewer" ? 403 : 200;\nexport const rowId = "rowId";\n');
    write(root, 't/new.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { rowId } from '../src.mjs'; test('rowId is exported', () => assert.equal(rowId, 'rowId'));\n");
    // the base test adapted: it still passes at the base (an existing file, read by test-edit-check, not by bite-check)
    write(root, 't/base.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('one is one', () => assert.equal(one(), 1)); // adapted\n");
    const r = handbackCheck(root, ['--since', base, '--brief', 'brief.md', '--command', CMD]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /^BITE: 1 test file\(s\) fail at /m);
    assert.match(r.out, /^ADAPTED: t\/base\.test\.mjs \(existed at /m);
    assert.match(r.out, /^EXTENDED: t\/base\.test\.mjs|^TEST-EDITS:/m);
    assert.match(r.out, /^TRACK: /m);
    assert.match(r.out, /^HANDBACK: clean$/m);
    assert.doesNotMatch(r.out, /^WEAK:/m);
  });
  test('red: AC-2067b a weak case, a deleted test and a missing literal refuse, exit 1; without a finding list the literal is recorded', () => {
    const { root, base } = repo();
    write(root, 't/new.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; test('also true', () => assert.equal(1, 1));\n");
    rmSync(join(root, 't', 'base.test.mjs'));
    write(root, 'brief.md', `${BRIEF}\n\n**Finding 5: a name.** The helper \`fooBar\` returns nothing. Expected: it returns the row.\n`);
    const r = handbackCheck(root, ['--since', base, '--brief', 'brief.md', '--command', CMD]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /^WEAK: t\/new\.test\.mjs passes at /m);
    assert.match(r.out, /^DELETED-TEST: t\/base\.test\.mjs/m);
    assert.match(r.out, /^LITERAL-MISSING: fooBar/m);
    assert.match(r.out, /^HANDBACK: refused \(.*weak.*test edit.*literal .*fooBar.*\)$/m);
    const j = JSON.parse(handbackCheck(root, ['--since', base, '--brief', 'brief.md', '--command', CMD, '--json']).stdout);
    assert.equal(j.verdict, 'refused');
    assert.ok(j.literals.missing.includes('fooBar'));
    assert.equal(j.literals.refuse, true);
    // no finding list: the literal is recorded, not refused
    const { root: r2root, base: r2base } = repo();
    write(r2root, 'brief.md', 'Rename the helper `fooBar` in src.mjs.\n');
    write(r2root, 't/new.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('bites', () => assert.equal(one(), 2));\n");
    const r2 = handbackCheck(r2root, ['--since', r2base, '--brief', 'brief.md', '--command', CMD]);
    assert.equal(r2.status, 0, r2.out);
    assert.match(r2.out, /^LITERAL-MISSING: fooBar/m);
    assert.match(r2.out, /^HANDBACK: clean$/m);
  });
  test('red: a literal in an untracked file or a changed file is carried; one only on a deleted line or in context is not; a case added to a base test is weak', () => {
    const { root, base } = repo();
    write(root, 'brief.md', `**Finding 1: x.** Expected: \`fooBar\` guards the route.\n\n**Finding 2: y.** Expected: \`renameNote\` refuses a viewer; the error names \`rowId\`.\n`);
    write(root, 'guard.mjs', 'export const fooBar = () => 403;\n');
    write(root, 'src.mjs', 'export const one = () => 2;\nexport const renameNote = (k) => k === "viewer" ? 403 : 200;\n');
    write(root, 't/new.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('bites', () => assert.equal(one(), 2));\n");
    const r = handbackCheck(root, ['--since', base, '--brief', 'brief.md', '--command', CMD, '--json']);
    const j = JSON.parse(r.stdout);
    assert.deepEqual(j.literals.missing, ['rowId'], 'fooBar sits in an untracked file, renameNote in a changed file; rowId is nowhere');
    // a deleted line is not carried
    const { root: r2, base: b2 } = repo();
    write(r2, 'brief.md', `**Finding 1: x.** Expected: \`renameNote\` is gone.\n\n**Finding 2: y.** Expected: nothing.\n`);
    write(r2, 'src.mjs', 'export const one = () => 2;\n');
    write(r2, 't/new.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one } from '../src.mjs'; test('bites', () => assert.equal(one(), 2));\n");
    const j2 = JSON.parse(handbackCheck(r2, ['--since', b2, '--brief', 'brief.md', '--command', CMD, '--json']).stdout);
    assert.deepEqual(j2.literals.missing, ['renameNote']);
    // a case appended to a test file that passes at the base is a weak case, not an ADAPTED pass
    const { root: r3, base: b3 } = repo();
    write(r3, 'src.mjs', 'export const one = () => 1;\nexport const renameNote = (k) => k === "viewer" ? 403 : 200;\nexport const rowId = "rowId";\n');
    // the base case reflowed (not added) and one tautology appended: one added case
    write(r3, 't/base.test.mjs', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { one } from '../src.mjs';\ntest('one is one', () => assert.equal(one(), 1));\ntest('tautology', () => assert.equal(1, 1));\n");
    const r3r = handbackCheck(r3, ['--since', b3, '--brief', 'brief.md', '--command', CMD]);
    assert.equal(r3r.status, 1, r3r.out);
    assert.match(r3r.out, /^WEAK: t\/base\.test\.mjs › 1 added case pass at /m);
    assert.match(r3r.out, /^HANDBACK: refused \(.*1 weak case/m);
    assert.deepEqual(handback.literalsOf('**Finding 1: x.** `curl` `fix` `README.md` `fooBar` `GET` `user_id` `FIX`'), ['README.md', 'fooBar', 'GET', 'user_id']);
  });
  test('red: AC-2067c not configured is exit 3 and never clean; a bad base and no repository are exit 2', () => {
    const { root, base } = repo();
    write(root, 'package.json', JSON.stringify({ name: 't', type: 'module', scripts: { test: 'vitest run' } }));
    write(root, 't/new.test.mjs', "import test from 'node:test'; test('x', () => {});\n");
    const r = handbackCheck(root, ['--since', base, '--brief', 'brief.md']);
    assert.equal(r.status, 3, r.out);
    assert.match(r.out, /handback-check: bite-check not configured/);
    assert.doesNotMatch(r.out, /HANDBACK: clean/);
    const bad = handbackCheck(root, ['--since', 'nosuchbase', '--brief', 'brief.md', '--command', CMD]);
    assert.equal(bad.status, 2, bad.out);
    const none = handbackCheck(tmp('kit-smart4-norepo-'), ['--since', 'HEAD', '--brief', 'x.md', '--command', CMD]);
    assert.equal(none.status, 2, none.out);
    assert.equal(handbackCheck(root, []).status, 2);
  });
  test('red: AC-2067d --run writes handback.json; tool-groups and the docs list the command', () => {
    const { root, base } = repo();
    mkdirSync(join(root, '.pipeline', 'k'), { recursive: true });
    write(root, 'src.mjs', 'export const one = () => 2;\nexport const renameNote = (k) => k === "viewer" ? 403 : 200;\nexport const rowId = "rowId";\n');
    write(root, 't/new.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one, rowId } from '../src.mjs'; test('bites', () => { assert.equal(one(), 2); assert.equal(rowId, 'rowId'); });\n");
    const r = handbackCheck(root, ['--since', base, '--brief', 'brief.md', '--command', CMD, '--run', 'k', '--track', 'FIX']);
    assert.equal(r.status, 0, r.out);
    const j = JSON.parse(readFileSync(join(root, '.pipeline', 'k', 'handback.json'), 'utf8'));
    for (const k of ['verdict', 'bite', 'testEdits', 'track', 'literals', 'reasons', 'since']) assert.ok(k in j, k);
    assert.equal(j.verdict, 'clean');
    assert.equal(groups.SCRIPTS['handback-check'], 'pipeline');
    assert.match(read('README.md'), /handback-check/);
    assert.match(read('scripts/lib/tool-groups.cjs'), /'handback-check': 'pipeline'/);
  });
});

describe('REQ-2068 — the walk', () => {
  test('red: AC-2068a expectedSentences reads the verified sentences per finding and flags the sweeps', () => {
    const s = sizer.expectedSentences(BRIEF);
    assert.equal(s.length, 3, JSON.stringify(s));
    assert.deepEqual(s.map((x) => x.finding), [1, 2, 3]);
    assert.deepEqual(s.map((x) => x.sweep), [false, true, true]);
    assert.match(s[1].text, /every documented write is refused/);
    assert.deepEqual(sizer.expectedSentences('no findings here'), []);
    const j = JSON.parse(sizeTask(tmp('kit-smart4-s-'), ['--text', BRIEF, '--no-repo', '--json']).stdout);
    assert.equal(j.sentences.length, 3);
  });
  test('red: AC-2068b --run writes walk.md with the items, the sweep mark and the control item on FIX', () => {
    const { root, base } = repo();
    mkdirSync(join(root, '.pipeline', 'k'), { recursive: true });
    write(root, 'src.mjs', 'export const one = () => 2;\nexport const renameNote = (k) => k === "viewer" ? 403 : 200;\nexport const rowId = "rowId";\n');
    write(root, 't/new.test.mjs', "import test from 'node:test'; import assert from 'node:assert/strict'; import { one, rowId } from '../src.mjs'; test('bites', () => { assert.equal(one(), 2); assert.equal(rowId, 'rowId'); });\n");
    const r = handbackCheck(root, ['--since', base, '--brief', 'brief.md', '--command', CMD, '--run', 'k', '--track', 'FIX']);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /^WALK: 4 items \(.*walk\.md\)$/m);
    const walk = readFileSync(join(root, '.pipeline', 'k', 'walk.md'), 'utf8');
    assert.match(walk, /^1\. .*refused with 403/m);
    assert.match(walk, /^2\. .*\(sweep: enumerate the set from its source\)/m);
    assert.match(walk, /^3\. .*writes nothing/m);
    assert.match(walk, /^4\. control: one request to a URL the application does not route/m);
    assert.equal(handback.walkItems(walk).length, 4);
    const small = handbackCheck(root, ['--since', base, '--brief', 'brief.md', '--command', CMD, '--run', 'k', '--track', 'SMALL']);
    assert.match(small.out, /^WALK: 3 items/m, 'no control item below FIX');
  });
  test('red: AC-2068c the FIX and ADDITIVE playbooks carry the walk and stay under 10 KB', () => {
    for (const [name, text] of [['fix', FIX], ['additive', ADDITIVE]]) {
      for (const phrase of ['WALK n:', 'Walk:', 'one per finding', 'no hand-written exclusion', 'atomicity', 'machine-readable', 'handback-check']) assert.ok(text.includes(phrase), `${name}: ${phrase}`);
      assert.ok(Buffer.byteLength(text) < 10 * 1024, `${name}: ${Buffer.byteLength(text)} bytes`);
    }
  });
});

describe('REQ-2069 — the literal and route-order rules', () => {
  test('red: AC-2069a the persona and the two playbooks carry the rules; no bed name ships', () => {
    for (const [name, text] of [['builder', BUILDER], ['fix', FIX], ['additive', ADDITIVE]]) {
      for (const phrase of ['literally', 'never improved', 'not-found', 'before the change']) assert.ok(text.replace(/\s+/g, ' ').includes(phrase), `${name}: ${phrase}`);
    }
    for (const rel of ['agents/module-builder.md', 'skills/references/track-fix.md', 'skills/references/track-additive.md', 'skills/smart/build-module-pipeline.md', 'skills/build-module-pipeline.md', 'scripts/lib/handback-check.cjs', 'hooks/claude-code/task-capture.cjs', 'hooks/claude-code/report-gate.cjs', 'hooks/claude-code/foreground-guard.cjs']) {
      assert.doesNotMatch(read(rel), /\/metrics|entityId|\bT37\b|ledger-xl/, `${rel} names the bed`);
    }
  });
});

describe('AM-29 — the caps', () => {
  test('red: AC-AM29a the router, the skill and the playbooks stay under the new caps', () => {
    assert.ok(ROUTER.split('\n').length < 90, `${ROUTER.split('\n').length} router lines`);
    assert.ok(Buffer.byteLength(ROUTER) < 7 * 1024, `${Buffer.byteLength(ROUTER)} router bytes`);
    assert.ok(FULL.replace(/\n$/, '').split('\n').length < 420, 'the skill stays under 420 lines');
    assert.ok(Buffer.byteLength(FIX) < 10 * 1024 && Buffer.byteLength(ADDITIVE) < 10 * 1024);
    assert.match(read('specs/pipeline-smart-4.spec.md'), /AM-29/);
  });
});
