/**
 * REQ-2070 and AM-30 — a test edit the brief asks for is not a refusal (specs/pipeline-smart-5.spec.md): the
 * permission sentence reader, the ADAPTED-TEST line, the hand-back file and the texts.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const edits = require('../scripts/lib/test-edit-check.cjs');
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
const git = (cwd, args) => sh(cwd, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
const editCheck = (cwd, args) => sh(cwd, process.execPath, [join(PACK, 'scripts', 'test-edit-check.mjs'), ...args]);
const handbackCheck = (cwd, args) => sh(cwd, process.execPath, [join(PACK, 'scripts', 'handback-check.mjs'), ...args]);

const SENTENCE = 'Keep the existing tests passing, except where a test asserts one of the behaviours above as it was; update those tests to the expected behaviour.';

/** A committed repository with a two-case test file and a passing test command. */
function committed() {
  const root = tmp('kit-smart5-');
  for (const d of ['src/modules/accounts', 'test/core']) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x', type: 'module', scripts: { test: 'node --test test/' } }));
  writeFileSync(join(root, 'src/modules/accounts/service.js'), 'export const limit = () => 10;\n');
  writeFileSync(join(root, 'test/core/core.test.js'), "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { limit } from '../../src/modules/accounts/service.js';\ntest('a', () => { assert.equal(limit(), 10); });\ntest('b', () => { assert.ok(true); });\n");
  git(root, ['init', '-q']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-qm', 'base']);
  return root;
}
const adapt = (root) => {
  writeFileSync(join(root, 'src/modules/accounts/service.js'), 'export const limit = () => 20;\n');
  writeFileSync(join(root, 'test/core/core.test.js'), "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { limit } from '../../src/modules/accounts/service.js';\ntest('a', () => { assert.equal(limit(), 20); });\ntest('b', () => { assert.ok(true); });\n");
};

describe('REQ-2070 — a test edit the brief allows in words is ADAPTED-TEST, recorded', () => {
  test('red: AC-2070a the permission sentence turns an unnamed assertion edit into ADAPTED-TEST, exit 0, with the sentence in the JSON', () => {
    const root = committed();
    adapt(root);
    const r = editCheck(root, ['--since', 'HEAD', '--text', SENTENCE]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.stdout, /^ADAPTED-TEST: test\/core\/core\.test\.js \(1 line\(s\) changed, no test case removed; the brief allows it: "Keep the existing tests passing, except where a test asserts one of the behaviours above as it was; update those tests to the expected behaviour\."\)$/m);
    assert.match(r.stdout, /^TEST-EDITS: 1 existing test-folder file\(s\) changed since HEAD, 0 refused/m);
    assert.doesNotMatch(r.stdout, /UNNAMED-TEST/);
    const j = JSON.parse(editCheck(root, ['--since', 'HEAD', '--text', SENTENCE, '--json']).stdout);
    assert.deepEqual(j.adapted, [{ path: 'test/core/core.test.js', removed: 1 }]);
    assert.equal(j.allows, SENTENCE);
    assert.deepEqual(j.unnamed, []);
  });
  test('red: AC-2070b without the sentence the same edit is UNNAMED-TEST, exit 1', () => {
    const root = committed();
    adapt(root);
    const r = editCheck(root, ['--since', 'HEAD', '--text', 'Add a route.']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.stdout, /^UNNAMED-TEST: test\/core\/core\.test\.js \(1 line\(s\) removed or changed; the brief does not name it\)$/m);
    assert.doesNotMatch(r.stdout, /ADAPTED-TEST/);
  });
  test('red: AC-2070c with the sentence, a lost test case is still refused', () => {
    const root = committed();
    writeFileSync(join(root, 'test/core/core.test.js'), "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { limit } from '../../src/modules/accounts/service.js';\ntest('a', () => { assert.equal(limit(), 20); });\n");
    const r = editCheck(root, ['--since', 'HEAD', '--text', SENTENCE]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.stdout, /^UNNAMED-TEST: test\/core\/core\.test\.js \(2 line\(s\) removed or changed, 1 test case\(s\) removed; the brief does not name it\)$/m);
  });
  test('red: AC-2070d the sentence forms read, the non-forms do not', () => {
    assert.equal(edits.adaptationAllowed(SENTENCE), SENTENCE);
    assert.equal(edits.adaptationAllowed('Fix the three findings.\nExisting tests may be updated where they assert the old behaviour.\nAdd tests.'), 'Existing tests may be updated where they assert the old behaviour.');
    assert.equal(edits.adaptationAllowed('Then adapt the affected tests to the new status code.'), 'Then adapt the affected tests to the new status code.');
    assert.equal(edits.adaptationAllowed('Module: accounts\n**Test edits:** allowed\nTrack: FIX'), '**Test edits:** allowed');
    assert.equal(edits.adaptationAllowed('Finding 1 changes what test/core/core.test.ts asserts.'), null);
    assert.equal(edits.adaptationAllowed('Add tests for the four findings. Keep the existing tests passing.'), null);
    assert.equal(edits.adaptationAllowed(''), null);
    assert.equal(edits.adaptationAllowed(null), null);
  });
  test('red: AC-2070e handback-check does not refuse an adapted test and writes adapted and allows into handback.json', () => {
    const root = committed();
    adapt(root);
    mkdirSync(join(root, 'test/modules'), { recursive: true });
    writeFileSync(join(root, 'test/modules/limit.test.js'), "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { limit } from '../../src/modules/accounts/service.js';\ntest('limit is 20', () => { assert.equal(limit(), 20); });\n");
    writeFileSync(join(root, 'brief.md'), `Finding 1: the limit is 10. Expected: \`limit\` answers 20.\n\n${SENTENCE}\n`);
    const r = handbackCheck(root, ['--since', 'HEAD', '--brief', 'brief.md', '--run', 'k', '--track', 'FIX', '--command', 'node --test {files}']);
    assert.doesNotMatch(r.out, /a refused test edit/, r.out);
    assert.match(r.out, /^ADAPTED-TEST: test\/core\/core\.test\.js/m);
    const hb = JSON.parse(readFileSync(join(root, '.pipeline/k/handback.json'), 'utf8'));
    assert.equal(hb.testEdits.refused, false);
    assert.deepEqual(hb.testEdits.adapted, [{ path: 'test/core/core.test.js', removed: 1 }]);
    assert.equal(hb.testEdits.allows, SENTENCE);
  });
  test('red: AC-2070f the texts name ADAPTED-TEST and the caps hold', () => {
    for (const rel of ['skills/smart/build-module-pipeline.md', 'skills/build-module-pipeline.md', 'skills/references/track-fix.md', 'skills/references/track-additive.md', 'skills/references/track-small.md', 'skills/references/track-medium.md', 'agents/module-builder.md', 'FEATURES.md', 'scripts/test-edit-check.mjs']) {
      assert.match(read(rel), /ADAPTED-TEST:/, rel);
    }
    const router = read('skills/smart/build-module-pipeline.md');
    assert.ok(router.split('\n').length <= 90, `router ${router.split('\n').length} lines`);
    assert.ok(Buffer.byteLength(router) < 7168, `router ${Buffer.byteLength(router)} bytes`);
    for (const rel of ['skills/references/track-fix.md', 'skills/references/track-additive.md']) assert.ok(Buffer.byteLength(read(rel)) < 10240, `${rel} ${Buffer.byteLength(read(rel))} bytes`);
  });
});
