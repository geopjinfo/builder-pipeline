/**
 * Spec import and README evidence (specs/spec-import-evidence.spec.md). Each test names the acceptance criterion it
 * asserts (AC-nnnn → REQ-nnnn in the spec).
 *
 *   REQ-2081  board-import --format openspec (a change folder or its tasks.md) and --format bmad (an epic folder, its
 *             tickets/ folder or its tickets.toml): source ids kept in Cites, statuses mapped, unknown shapes unmapped
 *   REQ-2082  check-ledgers LG-7: every CHANGELOG release at or above `since` carries one complete `Measured:` line;
 *             features.measuredLine (off) or --changelog; the kit's own CHANGELOG from 2.3.0
 *   REQ-2084  README § Evidence table (one row per measured batch, each naming its EXPERIMENTS section) and the CI badge
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const PACK = join(here, '..');
const FIXTURES = join(here, 'fixtures', 'board-import');
const script = (name) => join(PACK, 'scripts', `${name}.mjs`);
const cli = join(PACK, 'cli.js');
const read = (rel) => readFileSync(join(PACK, rel), 'utf8');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const project = () => {
  const dir = mkdtempSync(join(tmpdir(), 'builder-import-'));
  made.push(dir);
  spawnSync('git', ['init', '-q'], { cwd: dir });
  return dir;
};
const write = (dir, rel, text) => {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
};
const run = (cwd, file, args = []) => spawnSync(process.execPath, [file, ...args], { cwd, encoding: 'utf8', env: { ...process.env, BUILDER_CONFIG: '' } });
const rows = (board) => board.split('\n').filter((l) => /^\| T\d+ \|/.test(l));
const REGISTRY = '# Deferred\n\n| ID | Item | Status |\n|---|---|---|\n';

describe('REQ-2081 — board-import from an OpenSpec change folder', () => {
  test('AC-2081a: the change folder becomes one row per task line; the task number is in Cites; the heading and the change name are notes', () => {
    const dir = project();
    cpSync(join(FIXTURES, 'openspec'), join(dir, 'openspec'), { recursive: true });
    const r = run(dir, script('board-import'), ['--format', 'openspec', 'openspec/changes/add-dark-mode', '--out', 'tasks/dark-mode.md']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const board = readFileSync(join(dir, 'tasks', 'dark-mode.md'), 'utf8');
    assert.match(board, /^## P0 — Imported from openspec$/m);
    assert.match(board, /Brief: imported from openspec openspec\/changes\/add-dark-mode/);
    const rs = rows(board);
    assert.equal(rs.length, 3);
    assert.match(rs[0], /^\| T1 \| Create ThemeContext with light\/dark state \| 1\.1 \| DONE \| — \| under: 1\. Theme Infrastructure · change: Add dark mode \|$/);
    assert.match(rs[1], /^\| T2 \| Add CSS custom properties for colors \| 1\.2 \| PLANNED \|/);
    assert.match(rs[2], /^\| T3 \| Create ThemeToggle component \| 2\.1 \| PLANNED \| — \| under: 2\. UI Components/);
    assert.match(board, /^- line 6: Some prose line$/m, 'the prose line is unmapped with its number');
    assert.match(board, /^- ⚠ CONFIRM row numbers T1… follow the file order of tasks\.md/m);
    assert.match(r.stdout, /3 row\(s\) · 1 DONE · 1 DONE with no test named/);
  });

  test('AC-2081b: the tasks.md path stands for its folder, and a folder with no tasks.md is refused with nothing written', () => {
    const dir = project();
    cpSync(join(FIXTURES, 'openspec'), join(dir, 'openspec'), { recursive: true });
    const r = run(dir, script('board-import'), ['--format', 'openspec', 'openspec/changes/add-dark-mode/tasks.md', '--out', 'tasks/a.md']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(rows(readFileSync(join(dir, 'tasks', 'a.md'), 'utf8')).length, 3);
    write(dir, 'openspec/changes/empty/proposal.md', '# Empty\n');
    const bad = run(dir, script('board-import'), ['--format', 'openspec', 'openspec/changes/empty', '--out', 'tasks/b.md']);
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /no tasks\.md in the change folder/);
    assert.ok(!existsSync(join(dir, 'tasks', 'b.md')));
    write(dir, 'openspec/changes/prose/tasks.md', '# Tasks\n\nNo checklist here.\n');
    const none = run(dir, script('board-import'), ['--format', 'openspec', 'openspec/changes/prose', '--out', 'tasks/c.md']);
    assert.equal(none.status, 2);
    assert.match(none.stderr, /not an OpenSpec tasks\.md/);
  });
});

describe('REQ-2081 — board-import from a BMAD epic folder', () => {
  const imported = (dir, source = '_bmad-output/epic-rooms') => {
    cpSync(join(FIXTURES, 'bmad'), join(dir, '_bmad-output'), { recursive: true });
    const r = run(dir, script('board-import'), ['--format', 'bmad', source, '--out', 'tasks/rooms.md']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return { r, board: readFileSync(join(dir, 'tasks', 'rooms.md'), 'utf8') };
  };

  test('AC-2081c: one row per tickets.toml entry joined to its leaf file; the ticket id and the covered requirement ids are in Cites', () => {
    const { r, board } = imported(project());
    assert.match(board, /Brief: imported from bmad _bmad-output\/epic-rooms\/tickets/);
    const rs = rows(board);
    assert.equal(rs.length, 3);
    assert.match(rs[0], /^\| T1 \| Door tablet records check-ins \| story 1 · REQ-12 · E01-REQ-03 \| IN-PROGRESS \| — \| status: built · ⚠ CONFIRM BMAD stops at built; a person marks done · The tablet writes a check-in row\. · verify: a check-in appears in the ledger · context: src\/rooms\/checkin\.ts · file: story-door-tablet\.md \|$/);
    assert.match(rs[1], /^\| T2 \| Late check-in loses the room \| bug 2 · REQ-14 \| DONE \| — \| status: done · file: bug-late-checkin\.md · ⚠ CONFIRM evidence: the source says done and names no test \|$/);
    assert.match(rs[2], /^\| T3 \| Stray spike \| ⚠ CONFIRM spike without id \| PLANNED \| — \| status: draft · file: spike-stray\.md \|$/);
    assert.match(r.stdout, /3 row\(s\) · 1 DONE · 1 DONE with no test named/);
  });

  test('AC-2081d: unknown shapes are unmapped, not guessed: a TOML line, an entry of another type, a plan file; the lone leaf file is an inference', () => {
    const { board } = imported(project());
    assert.match(board, /^- line 18: tickets\.toml: weird line here$/m);
    assert.match(board, /^- line 20: tickets\.toml: entry 3 has type "task" — not story, spike or bug$/m);
    assert.match(board, /^- line 1: story-door-tablet-plan\.md: a plan for ticket 1, not a ticket$/m);
    assert.match(board, /^- ⚠ CONFIRM spike-stray\.md: no id in its frontmatter; the file stands alone/m);
    assert.doesNotMatch(board, /next_id/, 'the breakdown\'s own key is not a finding');
  });

  test('AC-2081e: the tickets/ folder and the tickets.toml path stand for the epic; an imported DONE with no test is LG-5 under check-ledgers', () => {
    const dir = project();
    const a = imported(dir, '_bmad-output/epic-rooms/tickets');
    assert.equal(rows(a.board).length, 3);
    rmSync(join(dir, 'tasks'), { recursive: true });
    const b = imported(dir, '_bmad-output/epic-rooms/tickets/tickets.toml');
    assert.equal(rows(b.board).length, 3);
    write(dir, 'EMPTY.md', REGISTRY);
    const r = run(dir, cli, ['check-ledgers', '--boards', 'tasks', '--registry', 'EMPTY.md']);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /\[LG-5\] tasks\/rooms\.md :: T2 /);
    assert.doesNotMatch(r.stdout, /\[LG-2\]/, 'every mapped status is in the board vocabulary');
    const progress = run(dir, script('board-progress'), ['tasks/rooms.md']);
    assert.equal(progress.status, 0, progress.stdout + progress.stderr);
  });

  test('red: AC-2081f a folder with neither tickets.toml nor a leaf file is refused and nothing is written; the usage names the four formats', () => {
    const dir = project();
    write(dir, 'epic-x/epic-x.md', '---\ntype: epic\n---\n');
    const r = run(dir, script('board-import'), ['--format', 'bmad', 'epic-x', '--out', 'b.md']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /not a BMAD epic or tickets folder/);
    assert.ok(!existsSync(join(dir, 'b.md')));
    const usage = run(dir, script('board-import'), ['--format', 'trello', 'x', '--out', 'b.md']);
    assert.equal(usage.status, 2);
    assert.match(usage.stderr, /ralph, spec-kit, openspec, bmad/);
  });

  test('AC-2081g: the pure readers — the TOML subset and the frontmatter subset', () => {
    const lib = require('../scripts/lib/board-import.cjs');
    const toml = lib.readToml('next_id = 3\n# a comment\n[[entry]]\nid = 1\ntype = "story"\ncovers = [\n  "REQ-1",\n  "REQ-2",\n]\nafter = [{ entry = 0, needs = "x" }]\nhitl = true\n[[entry]]\nid = "6a"\ntype = \'bug\'\n');
    assert.deepEqual(toml.root, { next_id: 3 });
    assert.equal(toml.tables.length, 2);
    assert.deepEqual(toml.tables[0].fields.covers, ['REQ-1', 'REQ-2']);
    assert.equal(toml.tables[0].fields.hitl, true);
    assert.deepEqual(toml.tables[0].fields.after, [{ inline: '{ entry = 0, needs = "x" }' }]);
    assert.equal(toml.tables[1].fields.id, '6a');
    assert.deepEqual(toml.unmapped, []);
    const fm = lib.readFrontmatter('---\ntype: story\nid: 1\ncovers: [REQ-12, "E01-REQ-03"]\ncontext:\n  - src/a.ts\n  - src/b.ts\nodd line\n---\nbody\n');
    assert.deepEqual(fm.fields, { type: 'story', id: 1, covers: ['REQ-12', 'E01-REQ-03'], context: ['src/a.ts', 'src/b.ts'] });
    assert.deepEqual(fm.unmapped, [{ line: 8, text: 'odd line' }]);
    assert.equal(lib.readFrontmatter('no frontmatter\n'), null);
  });
});

describe('REQ-2082 — the Measured: line (check-ledgers LG-7)', () => {
  const lib = require('../scripts/lib/measured-line.cjs');
  const LOG = [
    '## [Unreleased]',
    '',
    '## [2.3.0] — 2026-12-30',
    '',
    '- A change.',
    '- Measured: EXPERIMENTS §31, tenth-01: 50 of 50 solved, 0.93 USD per run.',
    '',
    '## [2.2.1] — 2026-12-28',
    '',
    '- README for the npm page.',
    '',
  ].join('\n');
  const BOARD = '# b — build board\n\n| # | Task | Cites | Status | Test-seed / evidence | Notes |\n|---|---|---|---|---|---|\n| T1 | a | — | PLANNED | — | — |\n';
  const ledgers = (dir) => {
    write(dir, 'tasks/b.md', BOARD);
    write(dir, 'DEFERRED_TASKS.md', REGISTRY);
  };

  test('AC-2082a: a release at or above since with the line passes; an older release is not read; a release without the line is LG-7', () => {
    assert.deepEqual(lib.check(LOG, { since: '2.3.0' }), { problems: [], checked: 1 });
    const all = lib.check(LOG);
    assert.equal(all.checked, 2);
    assert.equal(all.problems.length, 1);
    assert.equal(all.problems[0].version, '2.2.1');
    assert.equal(all.problems[0].rule, 'LG-7');
    assert.match(all.problems[0].msg, /no "Measured:" line/);
  });

  test('AC-2082b: the line needs the section, the batch, the solved count and the cost; "Measured: none — <why>" is complete; two lines are one too many', () => {
    assert.deepEqual(lib.parts('EXPERIMENTS §31, tenth-01: 50 of 50 solved, 0.93 USD per run.').missing, []);
    assert.deepEqual(lib.parts('section 4, batch run-03: 9 of 10 solved, 0.40 USD per run').missing, []);
    assert.deepEqual(lib.parts('§31, tenth-01: 50 of 50 solved').missing, ['the cost per run (n.nn USD)']);
    assert.deepEqual(lib.parts('tenth-01: 50 of 50 solved, 0.93 USD').missing, ['the EXPERIMENTS section (§n)']);
    assert.deepEqual(lib.parts('§31: 0.93 USD').missing, ['the batch (a name such as tenth-01)', 'the solved count (n of m)']);
    assert.deepEqual(lib.parts('none — a docs-only release').missing, []);
    assert.deepEqual(lib.parts('none').missing, ['the reason after "none —"']);
    const twice = lib.check('## [1.0.0]\n- Measured: §1, a-01: 1 of 1 solved, 0.10 USD\n- Measured: §1, a-01: 1 of 1 solved, 0.10 USD\n');
    assert.equal(twice.problems.length, 1);
    assert.match(twice.problems[0].msg, /2 "Measured:" lines/);
    const bold = lib.check('## [1.0.0]\n\n**Measured:** none — docs only.\n');
    assert.deepEqual(bold.problems, []);
  });

  test('AC-2082c: check-ledgers reads the rule only when features.measuredLine is on or --changelog is given; off, the PASS line is unchanged', () => {
    const dir = project();
    ledgers(dir);
    write(dir, 'CHANGELOG.md', LOG);
    const off = run(dir, cli, ['check-ledgers']);
    assert.equal(off.status, 0, off.stdout);
    assert.match(off.stdout, /^check-ledgers: PASS — 1 board\(s\), 0 registry row\(s\), 0 violations\.$/m);
    const flag = run(dir, cli, ['check-ledgers', '--changelog', 'CHANGELOG.md']);
    assert.equal(flag.status, 1, flag.stdout);
    assert.match(flag.stdout, /\[LG-7\] CHANGELOG\.md :: 2\.2\.1 — release 2\.2\.1 has no "Measured:" line .* \(line 8\)/);
    assert.match(flag.stdout, /LG-7 a release entry names its measurement/);
    const since = run(dir, cli, ['check-ledgers', '--changelog', 'CHANGELOG.md', '--measured-since', '2.3.0']);
    assert.equal(since.status, 0, since.stdout);
    assert.match(since.stdout, /^check-ledgers: PASS — 1 board\(s\), 0 registry row\(s\), 1 changelog release\(s\), 0 violations\.$/m);
    write(dir, 'builder.config.json', JSON.stringify({ schema: 2, features: { measuredLine: { state: 'on', file: 'CHANGELOG.md', since: '2.3.0' } } }));
    const key = run(dir, cli, ['check-ledgers']);
    assert.equal(key.status, 0, key.stdout);
    assert.match(key.stdout, /1 changelog release\(s\)/);
    write(dir, 'builder.config.json', JSON.stringify({ schema: 2, features: { measuredLine: { state: 'on', file: 'HISTORY.md' } } }));
    const missing = run(dir, cli, ['check-ledgers']);
    assert.equal(missing.status, 1, missing.stdout);
    assert.match(missing.stdout, /\[LG-0\] HISTORY\.md :: - — changelog missing/);
  });

  test('red: AC-2082d --measured-since without --changelog, a flag without a value and a non-version are usage errors', () => {
    const dir = project();
    ledgers(dir);
    const alone = run(dir, cli, ['check-ledgers', '--measured-since', '2.3.0']);
    assert.equal(alone.status, 1);
    assert.match(alone.stderr, /--measured-since needs --changelog <file>/);
    const bare = run(dir, cli, ['check-ledgers', '--changelog']);
    assert.equal(bare.status, 1);
    assert.match(bare.stderr, /--changelog needs a value/);
    const bad = run(dir, cli, ['check-ledgers', '--changelog', 'CHANGELOG.md', '--measured-since', 'latest']);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /--measured-since takes a version such as 2\.3\.0/);
  });

  test('AC-2082e: the key defaults to off in the registry and the template; since is validated; FEATURES.md has the row', () => {
    const profile = require('../scripts/lib/profile.cjs');
    assert.deepEqual(profile.FEATURES.measuredLine.defaults, { state: 'off', file: 'CHANGELOG.md', since: null });
    assert.match(read('PIPELINE_PROFILE.template.md'), /"measuredLine":\s+\{ "state": "off", "file": "CHANGELOG\.md", "since": null \}/);
    assert.match(read('FEATURES.md'), /^\| Measured line \|/m);
    const dir = project();
    write(dir, 'builder.config.json', JSON.stringify({ schema: 2, features: { measuredLine: { state: 'on', since: 'v2' } } }));
    const r = run(dir, script('features'));
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout + r.stderr, /features\.measuredLine\.since: a version such as "2\.3\.0" or null/);
  });

  test('AC-2082f: the kit turns the rule on from 2.3.0, and its own CHANGELOG passes it', () => {
    const profile = require('../scripts/lib/profile.cjs');
    const { settings } = profile.load(PACK);
    assert.deepEqual(settings.features.measuredLine, { state: 'on', file: 'CHANGELOG.md', since: '2.3.0' });
    const r = lib.check(read('CHANGELOG.md'), { since: '2.3.0' });
    assert.deepEqual(r.problems, [], 'every kit release from 2.3.0 carries its Measured: line');
  });
});

describe('REQ-2084 — README evidence table and CI badge', () => {
  const readme = read('README.md');
  const experiments = read('EXPERIMENTS.md');
  const section = readme.slice(readme.indexOf('## 📏 Evidence'), readme.indexOf('## 🛠️ Working on the kit itself'));
  const table = section.split('\n').filter((l) => /^\| [a-z]+-\d+ \|/.test(l));

  test('AC-2084a: one row per measured batch, third-01 to deepswe-01, with a date, a bed, solved of total, USD per run and the EXPERIMENTS section', () => {
    const names = table.map((l) => l.split('|')[1].trim());
    // REQ-2104: the public bed, the Codex bed and the DeepSWE bed rows (EXPERIMENTS §33) follow the third-bed rows.
    assert.deepEqual(names, ['third-01', 'fourth-01', 'fifth-01', 'sixth-01', 'seventh-01', 'eighth-01', 'ninth-01', 'tenth-01', 'public-01', 'public-02', 'public-03', 'public-04', 'codex-02', 'deepswe-01']);
    assert.match(section, /^\| Batch \| Date \| Bed \| Arm: solved of total \| USD per run \| Where \|$/m);
    for (const row of table) {
      const cells = row.split('|').map((c) => c.trim());
      assert.match(cells[2], /^\d{4}-\d{2}-\d{2}$/, `${cells[1]}: a date`);
      assert.match(cells[4], /\b\d+ of \d+\b/, `${cells[1]}: solved of total`);
      assert.match(cells[5], /\d\.\d{2}/, `${cells[1]}: USD per run`);
      assert.match(cells[6], /^\[§\d+(?:, §\d+)*\]\(EXPERIMENTS\.md\)$/, `${cells[1]}: the section link`);
    }
  });

  test('AC-2084b: every batch and every section a row names exist in EXPERIMENTS.md', () => {
    for (const row of table) {
      const cells = row.split('|').map((c) => c.trim());
      assert.ok(experiments.includes(cells[1]), `EXPERIMENTS.md names ${cells[1]}`);
      for (const n of cells[6].match(/\d+/g)) assert.match(experiments, new RegExp(`^## ${n}\\. `, 'm'), `EXPERIMENTS.md has §${n}`);
    }
  });

  test('AC-2084c: the CI badge is in the generated block, from package.json repository and the one workflow file', () => {
    const badges = require('../scripts/readme-badges.cjs');
    assert.equal(badges.ciBadge(), 'https://github.com/geopjinfo/builder-pipeline/actions/workflows/test.yml/badge.svg?branch=main');
    assert.ok(badges.badgeLines().some((l) => l.includes('alt="ci"') && l.includes('/actions/workflows/test.yml/badge.svg')));
    assert.deepEqual(badges.check(readme), []);
    assert.ok(readme.includes('<img alt="ci" src="https://github.com/geopjinfo/builder-pipeline/actions/workflows/test.yml/badge.svg?branch=main">'));
  });
});
