# Spec — spec-import-evidence: import BMAD and OpenSpec work, name each release's measurement, show the evidence

Module: spec-import-evidence
Status: draft
Ratified-by: George (standing OK of 28 December 2026 09:27Z: "take my standing OK and proceed instruction so nothing wait for me")

> Lane C5 of the 2.3.0 plan (https://claude.ai/artifact/WsHEkm98o7a98AnoEvm6Wt, "Execution: parallel lanes"). It extends
> `specs/toolkit-standalone.spec.md` (REQ-301 to REQ-306, the board importer) and `specs/toolkit-distribution.spec.md`
> (REQ-505 to REQ-508, the README badges). Maintainer-only; it does not ship. Check it with
> `npx --no-install builder-pipeline run spec-check specs/spec-import-evidence.spec.md`.

## Intent

The peer survey of 28 December 2026 found two spec-driven kits with task files the kit cannot read: BMAD v7 keeps a
ticket tree (`tickets/tickets.toml` and `story-*.md` leaf files with `REQ-NN` ids in `covers`) and OpenSpec keeps a
change folder (`openspec/changes/<name>/tasks.md` with `- [ ] 1.1` lines). A team on either tool gets no ledger gate,
no progress block and no audit from the kit. The same survey found that no peer publishes a solve rate with a cost,
and that the kit's own release notes do not say what each release was measured on. George asked for a table of the
nine adopt items and approved the plan: the importer reads both formats, every release entry from 2.3.0 carries one
`Measured:` line that a gate checks, and the README shows every measured batch in one table with a CI badge.

## Scope

- In: `board-import --format openspec` and `--format bmad` (REQ-2081) · the `Measured:` line rule, LG-7, in
  `check-ledgers`, behind `features.measuredLine` or `--changelog` (REQ-2082, REQ-2083) · the README § Evidence table
  and the CI badge in the generated block (REQ-2084) · FEATURES, README, llms.txt · D231 to D233.
- Out: importers for BMAD programs and initiatives (an epic's `tickets/` folder is the unit a build reads) · reading
  BMAD `*-result.md` or plan files as status (the leaf file's `status` is what `tickets.py` reads) · OpenSpec delta
  specs (`specs/*/spec.md`; a later importer) · the hard public bed row of the table (REQ-2085, lane L4) · a version
  bump or tag (George's word).

### INVARIANTS

- Zero dependencies and Node 18. The TOML and frontmatter readers are subsets written for the two shapes; a line
  outside the subset is unmapped, never guessed (the rule of REQ-303).
- A board the importer writes is read by `check-ledgers` and `board-progress` as a build board (REQ-306): row ids are
  `T<n>`, statuses are in the board vocabulary, and a DONE whose source names no test keeps `—` as evidence.
- `check-ledgers` with `features.measuredLine` off and no `--changelog` prints what it printed before: an adopter's
  changelog is never judged by a rule it did not switch on.
- The CI badge is computed from `package.json` `repository` and the one workflow file, as the other badges are
  computed from their sources (REQ-505).

## Actors

| Actor | Source |
|---|---|
| a team that runs another orchestrator | toolkit-standalone intent |
| the ledger gate | cli.js `check-ledgers` |
| the kit's maintainer | RELEASING.md |
| a reader of the README | README § Evidence |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2081 | `board-import --format openspec <change folder or its tasks.md>` writes one row per `- [ ] <n.n> <task>` line, `T<n>` in file order, the task number in Cites, `[x]` as DONE and `[ ]` as PLANNED, the section heading and the proposal's title as notes. `board-import --format bmad <epic folder, its tickets/ folder or its tickets.toml>` writes one row per `[[entry]]` of `tickets.toml` joined to its leaf file by `id`, then one per leaf file (`story-`, `bug-`, `spike-*.md`) the breakdown does not list; Cites holds `<type> <id>` and every id in `covers`; the leaf file's `status` maps done → DONE, dropped → DROPPED, in-progress, blocked, in-review and built → IN-PROGRESS, draft, ready-for-dev or none → PLANNED; the stated status, `verify`, `context` and the file name are notes. A TOML line, a frontmatter line, an entry type or a file outside the subset is listed under `## Unmapped`; a leaf file without an id is listed under `## Inferred`. | a team that runs another orchestrator | behaviour | plan item 7; survey §5.1 |
| REQ-2082 | With `features.measuredLine` on (`file`, `since`) or `--changelog <file> [--measured-since <version>]`, `check-ledgers` reads every `## [X.Y.Z]` release section at or above `since` (every one when `since` is null) and reports LG-7 when the section has no line `Measured: …` (plain, a list item or bold), has more than one, or has one that lacks the EXPERIMENTS section (`§n`), the batch, the solved count (`n of m`) or the cost (`n.nn USD`); `Measured: none — <why>` is complete. The PASS line counts the releases read. A missing changelog is LG-0. The kit's own profile turns the rule on from 2.3.0. | the ledger gate, the kit's maintainer | behaviour | plan item 8 |
| REQ-2083 | `check-ledgers` refuses `--measured-since` without `--changelog`, a flag without its value, and a `since` that is not a version; `features.measuredLine.since` that is not a version or null is a profile error. The key defaults to `off`, so a project's changelog is not read until the project asks. | the ledger gate | refusal | AGENTS.md rule 11; D216 |
| REQ-2084 | README § Evidence holds one table with a row per measured batch (third-01 to tenth-01 as the figures stand on 28 December 2026): batch, date, bed, arm with solved of total, USD per run, and the EXPERIMENTS section that holds the method and the decision. The generated badge block carries a CI status badge built from `package.json` `repository` and the one workflow file. | a reader of the README | effect | plan item: evidence; survey §8 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2081a | REQ-2081 | assert | the fixture change folder `openspec/changes/add-dark-mode` (three task lines, one checked, one prose line, `proposal.md` titled "Add dark mode") | `run board-import --format openspec openspec/changes/add-dark-mode --out tasks/dark-mode.md` | exit 0; three rows; `T1` cites `1.1` and is DONE with notes `under: 1. Theme Infrastructure · change: Add dark mode`; `T2` cites `1.2`, PLANNED; the prose line is unmapped with its line number; the row numbering is an inference |
| AC-2081b | REQ-2081 | assert | the same fixture; a change folder without `tasks.md`; a `tasks.md` with no task line | the `tasks.md` path is given; the two bad folders are given | the path stands for its folder (three rows); each bad folder is refused with exit 2 and nothing written |
| AC-2081c | REQ-2081 | assert | the fixture epic `epic-rooms` (two entries joined to leaf files, one `task` entry, a stray spike without id, a plan file, a stray TOML line) | `run board-import --format bmad _bmad-output/epic-rooms --out tasks/rooms.md` | exit 0; `T1` cites `story 1 · REQ-12 · E01-REQ-03`, IN-PROGRESS, notes carry `status: built`, the stop-at-built flag, `verify:`, `context:` and the file; `T2` cites `bug 2 · REQ-14`, DONE with the evidence flag; `T3` is the spike, PLANNED |
| AC-2081d | REQ-2081 | assert | the same board | the Unmapped and Inferred sections are read | the TOML line, the `task` entry and the plan file are unmapped with their line numbers; the spike without id is an inference; `next_id` is no finding |
| AC-2081e | REQ-2081 | assert | the same epic | the `tickets/` folder and the `tickets.toml` path are given; `check-ledgers --boards tasks --registry EMPTY.md`; `board-progress` | each path reads the epic; LG-5 names `T2` and no LG-2 is reported; the progress script exits 0 |
| AC-2081f | REQ-2081 | assert | an epic folder with only its own file; an unknown format | `run board-import --format bmad epic-x --out b.md`; `--format trello` | exit 2, nothing written; the usage names `ralph, spec-kit, openspec, bmad` |
| AC-2081g | REQ-2081 | assert | TOML and frontmatter texts of the two subsets | the pure readers run | root keys, tables, strings, numbers, booleans, multi-line arrays and inline tables are read; a flow list and a block list are read; a line outside the subset is unmapped with its number |
| AC-2082a | REQ-2082 | assert | a changelog with 2.3.0 (a complete line) and 2.2.1 (none) | `check(text, { since: '2.3.0' })`; `check(text)` | no problem, one release read; one LG-7 on 2.2.1, two read |
| AC-2082b | REQ-2082 | assert | lines with one part missing, `none — <why>`, `none`, two lines in one release, a bold line | the parts are read | each missing part is named; `none —` is complete; `none` lacks its reason; two lines are one problem; bold passes |
| AC-2082c | REQ-2082 | assert | a project with a board, a registry and the changelog above | `check-ledgers`; `--changelog CHANGELOG.md`; `--measured-since 2.3.0`; the key on through `builder.config.json`; the key naming a missing file | the PASS line is unchanged with the key off; LG-7 names 2.2.1 with its line; PASS counts `1 changelog release(s)`; the key reads as the flag; the missing file is LG-0 |
| AC-2082d | REQ-2083 | assert | the same project | `--measured-since 2.3.0` alone; `--changelog` with no value; `--measured-since latest` | each exits 1 with a usage line naming the fault |
| AC-2082e | REQ-2083 | assert | the registry, the template, FEATURES.md; a config with `since: "v2"` | read; `run features` | the defaults are `off`, `CHANGELOG.md`, null; the template row and the FEATURES row exist; `features.measuredLine.since` is reported |
| AC-2082f | REQ-2082 | assert | the kit's own profile and CHANGELOG | read | `measuredLine` is on from 2.3.0; every kit release at or above 2.3.0 carries a complete line |
| AC-2084a | REQ-2084 | assert | README § Evidence | the table is read | eight rows, third-01 to tenth-01, each with a date, `n of m`, a cost and a `[§n](EXPERIMENTS.md)` link |
| AC-2084b | REQ-2084 | assert | the same table and EXPERIMENTS.md | each row's batch and sections are looked up | every batch name appears in EXPERIMENTS.md and every section heading exists |
| AC-2084c | REQ-2084 | assert | package.json and `.github/workflows/` | `ciBadge()`, `badgeLines()`, `check(README)` | the badge URL is the repository's workflow badge; the block holds it; the README matches the block |

## Expected effect and measurement

| Requirement | Effect | Measurement |
|---|---|---|
| REQ-2081 | a BMAD or OpenSpec team runs the ledger gate and the progress block over its own work | fixture accuracy: every entry and task line of the fixtures becomes a row with the right id and text (the plan's keep rule, 100 percent) |
| REQ-2082 | every kit release from 2.3.0 names what it rests on | `check-ledgers` on the kit repo reports no LG-7 at each release |
| REQ-2084 | a reader finds every measured batch in one place | the table's batch names and sections resolve in EXPERIMENTS.md (AC-2084b) |

## API contract

No API contract — the module is a set of command-line tools with exit codes, printed lines and a Markdown table; it serves no HTTP interface.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|

## Decisions

| Id | Decision | Reasoning | Date |
|---|---|---|---|
| D231 | A BMAD `built` or `in-review` ticket imports as IN-PROGRESS with a `⚠ CONFIRM` note, and `verify` is a note, not evidence. | BMAD's own rule: builds stop at `built`; only a person or an orchestrator marks `done`. `verify` says how to check, not that a named test ran; LG-5 is the right reading of an unevidenced DONE (REQ-304). | 2026-12-28 |
| D232 | The `Measured:` rule is a `§16` key, `features.measuredLine`, default off, with a `since` version; the kit's own profile turns it on from 2.3.0. | A gate that judges every adopter's changelog history on the day it ships teaches them to ignore the gate; `since` lets a project start at its next release. The kit starts where the plan says, 2.3.0 (D214). | 2026-12-28 |
| D233 | The README evidence table is written by hand with the figures as EXPERIMENTS states them; a test checks that every batch and section it names exists there. The CI badge is computed like the other badges. | The figures live in EXPERIMENTS prose and tables of different shapes; a generator would need a figure format that does not exist yet. The drift that can be caught by a script (a batch or section that is not there) is caught. | 2026-12-28 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why not read BMAD `*-result.md` files for the status? | REQ-2081 | `tickets.py` reads the leaf file's `status` and a plan's `status` through its `ticket` key; result files are a build's output, not the record. The importer reads what the tracker reads. Answered 2026-12-28. |
| Q-2 | Why does OpenSpec get `T<n>` ids and not `1.1`? | REQ-2081 | `check-ledgers` reads a task row by its `T<n>` id (REQ-306); the stated number stays in Cites, as the ralph story id does (REQ-301). Answered 2026-12-28. |
