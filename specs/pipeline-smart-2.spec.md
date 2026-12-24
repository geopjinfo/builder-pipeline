# Spec — pipeline-smart-2: the FIX reading, the FIX playbook, the test-edit check and the report gate

Module: pipeline-smart-2
Status: drafted under the autonomy mandate of 16 November 2026; ratification pending (George's ask of 23 December 2026: "before benchmarks run, now improve this, take it as far as this goes"; a second pass the same day: "get a fresh group of agents with suitable personas and pick it apart, and fix whatever's weakest")

> The seventh round of cost work, read from fourth-01 (Library `benchmark/fourth-01/fourth-01-report.md`, kit
> decisions D180 to D183) and from the smart-mode hand-over. It extends `specs/pipeline-smart.spec.md` (REQ-2051 to
> REQ-2055), `specs/pipeline-cost-5.spec.md` (REQ-2045) and `specs/pipeline-sizing.spec.md` (REQ-2007). Maintainer-only;
> it does not ship.

## Intent

Fourth-01 read the kit at 49 of 50 and 1.05 USD per run, 1.41 times the plain conventions file, and left four
findings for the kit to fix before fifth-01 measures `--smart`:

1. **The sizer misses the bed.** The third-bed briefs are finding lists that name 3 to 6 modules by name and almost no
   path. `size-task` read SMALL on 8 of 10; of the 88 fourth-01 kit cells that recorded a track, 80 recorded FIX or ADDITIVE. A smart
   run on this bed would have loaded the small playbook, dispatched the builder, and escalated into the full
   playbook: the saving gone and a dispatch wasted.
2. **The report header is missing.** 25 to 34 of 50 kit runs per arm ended with no `Track:` line, with the rule in
   the skill; the harness and the experimental keys read nothing from them.
3. **The tampering miss.** Every miss on T44, T36 and T39 was a line removed or changed in an existing test file the
   task did not name, with every hidden test passing. Nothing in the hand-back named the test files.
4. **Weak assertions stayed.** E wrote 1.74 weak assertions per run (B 1.44) with the `WEAK:` line reported and acted
   on after the hand-back, by a re-dispatch.

The readings behind each row:

| Reading | Value | Source |
|---|---|---|
| `size-task` on the ten third-bed briefs, first sizer | SMALL on 8 (T41 ADDITIVE on "migration", T35 SMALL on one path) | smart-mode hand-over, 23 Dec |
| Tracks the fourth-01 kit cells recorded (`record.track`, 200 kit cells, 88 with a track) | FIX 42, ADDITIVE 38, FULL 4, SMALL 3, MEDIUM 1; the SMALL and MEDIUM ones "run directly" | results/fourth-01 record.json |
| Reports with no `Track:` line | E 26, E-fg 34, E-lean 25, E-plan 31 of 50 | fourth-01 report |
| The T44 miss | two lines of `test/core/core.test.ts` changed in 11 cells across every arm, hidden tests 100 percent | fourth-01 report, D180 |
| Weak assertions per run | E 1.74, B 1.44; where the builder ran, 1.06 | fourth-01 report |
| Cost of the cells that ran four auditors against one or none | 2.4 to 4.5 USD against 1.0 to 1.7, same solved rate | results/fourth-01, T37 and T39 |
| Tester dispatches, arm E | 2 of 50 cells at 49 of 50 solved | fourth-01 per-seat table |

## Scope

- In: the FIX and module-name readings of `size-task` (REQ-2056) · `test-edit-check` (REQ-2057) · the FIX playbook
  (REQ-2058) · the WEAK refusal (REQ-2059) · the report gate (REQ-2060) · the header rule first in the texts
  (REQ-2061) · the EXPERIMENTS §31 before-rows.
- Out: changing the default install (the §31 keep rule decides) · the track limits · a model-based sizer · the
  benchmark side of D180 (the task names the file) · the Codex target.

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/`.
- `size-task` and `test-edit-check` are free checks: no §16 feature, no off state; neither writes a file.
- The size is a floor (REQ-2003). FIX sits between MEDIUM and ADDITIVE in the one direction; a FIX run that meets a
  decision about what to build, a dependency, a permission key or a protected path continues in the full playbook as
  ADDITIVE. Nothing de-escalates.
- The hooks are copied, never armed (rule 10); hook trust applies; a failure in a hook passes.
- The router stays under 80 lines and 6 KB; the skill under 400 lines; the FIX playbook under 8 KB.
- Every installed file maps to one tool group.

## Actors

| Actor | Source |
|---|---|
| the orchestrator | skills/smart/build-module-pipeline.md, skills/build-module-pipeline.md, skills/references/track-fix.md |
| the builder seat | agents/module-builder.md, hooks/claude-code/handback-gate.cjs |
| the session as it ends | hooks/claude-code/report-gate.cjs |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2056 | `size-task` reads, after the hint line, the bounded context and the hard signals (a dependency, a permission key, a protected path) and before the file count: a **verified finding list** as `FIX`, exit 4, `load: references/track-fix.md`, the reason naming the count and the modules it touches. A finding is an enumerated item (`Finding n`, `Incident n`, `### Defect n`, `Part n`, or a numbered bold item) with its expected behaviour or a reproduction: a labelled item counts when the brief carries one such phrase anywhere, a numbered bold item only when its own block does (acceptance criteria and step lists are not findings); two or more make the list. The sizer also counts the **modules the brief names**: its source paths (as before) plus the repository's module directories (the folders under each source root, and the children of a `modules`, `packages`, `apps`, `services`, `features` or `domains` folder; `src/lib` and `src/app` are layers) that the brief uses as a directory mention once (a path segment, a route segment, a whole backtick span) or as a plain word twice in its on-disk number (`payments … payments`; a sentence-final word, a file basename, a dotted event name and a URL are not mentions); a layer name (`core`, `shared`, `api`, `cli`, `report`, `jobs`, …) counts from a path segment only. Two modules is ADDITIVE. A mention of the migrations table or the migration guide is not an addition; "add a migration" is. `--repo <dir>` names the repository (default the project root); `--no-repo` reads the brief alone; an unreadable folder is no modules. `--json` adds `trackLine`, `findings` (the verified count) and `named.modules`. `track-check` reads `src/modules/<name>/…` as the module `<name>` and `src/modules/<file>` as the root. | the orchestrator | behaviour | intent 1, D184, D185, D191 |
| REQ-2057 | `npx builder-pipeline run test-edit-check --since <base> [--brief <file> \| --text "<brief>"] [--json]` lists the test-folder files changed since the base with the distinctions the benchmark grader makes (every tracked file under a test folder counts): a deleted file, a fixture included, is `DELETED-TEST: <path>`; a renamed one `RENAMED-TEST: <old> → <new>` (move it back); a modified one the brief does not name is `HELPER-EDITED: <path> (+a -r)` when it holds no test case at the base (recorded, not refused), `EXTENDED: <path> (+n lines, …)` when nothing was removed or only import lines were rewrapped with no test case lost, and `UNNAMED-TEST: <path> (n line(s) removed or changed…)` otherwise; a modified one the brief names (its path appears in the brief) is `NAMED-TEST:`, refused when a test case was removed; added files are new tests. A summary line `TEST-EDITS: … n refused`, or `test-edit-check: no existing test file changed since <base>`; with the literal base `HEAD` both carry the note that a committed change is not measured. Exit 1 on any `UNNAMED-TEST:`, `DELETED-TEST:`, `RENAMED-TEST:` or a named file that lost a case, 0 otherwise, 2 on a bad argument. In the `pipeline` group. The playbooks and the skill run it in the hand-back check on every track with the run's `Base:` commit: a refused line is a `FIX-n` row (restore the file, assert in a new test file); when the brief's expected behaviour contradicts the old assertion the edit stays, changes the fewest lines, and the report names the file and the behaviour under `Needs a human`, with the text saying that a reviewer or a grader reads such an edit as a miss whatever the report says. The builder persona states the rule (never rename, move or delete a test file; only assertion lines, never a `test(` case) and returns `tests added: <files>`. | the orchestrator, the builder seat | behaviour | intent 3, D186, D190 |
| REQ-2058 | `skills/references/track-fix.md` holds the FIX steps and nothing else, under 8 KB: Phase 0.5 (the `Track:` line the router wrote, `Base:`, the board in the `<boards>/README.md` format with one `FIX-n` row per finding), Phase 2 (the builder with `PLAN-PATH none (FIX)` and the finding list last; the five builder rules; the hand-back check: claims, `bite-check`, `test-edit-check`, `track-check` as a reading whose file and module limits do not apply, `files changed:`), Phase 3 (the tier run defined: `commands.tier` per `commands.tiers` entry, teed to a log; no §16 commands → the project's scripts once; `module-tester` only for the findings no added test asserts), 3b, Phase 4 (**one** auditor, only when a finding names its domain and no added test asserts that rule, else `4 skipped (FIX: no auditor domain named; tiers green)`; the rest `skipped (FIX: domain not named)`), Phase 6 (the orchestrator's own verdict, as on SMALL and MEDIUM, unless an auditor returned a finding or a hand-back needed a retry: then `module-reviewer` once), 6.5, Phase 7 (the report; a feature-controlled phase is `skipped (not configured)`, never `(FIX)`; the pack only when a human-only change exists, else `none (FIX: no human-only change)`), the escalation into the full playbook as ADDITIVE. The builder, tester and reviewer personas accept `PLAN-PATH none (FIX)`. The router routes `FIX` to it; the full skill points at it; `size-task` loads it; it installs with the references in every install. | the orchestrator | behaviour | intent 1, D189, D190 |
| REQ-2059 | `features.handbackGate.refuseWeak` (default `true`, inside the experimental-off key; `false`, `"false"` and `0` turn it off): when the three lines are present and the bite-check line reads as bite-check prints it, `WEAK: <file> passes at <base>` at the start of a line (or after `bite-check:`) or `; WEAK: <n>` with n above zero at the end of the `BITE:` line, the hook returns `decision: block` with a reason naming REQ-2059 and the fix (make the test fail at the base, run `bite-check` again, quote the `BITE:` line); prose such as "WEAK: 0" or "the WEAK: lines are fixed" is not a WEAK reading; `refuseWeak: false` returns the REQ-2045 behaviour. The `bite-check: no test files changed since <base>` line satisfies the bite-line requirement. The playbooks, the router and the skill call a `WEAK:` line a refusal: the hand-back is not accepted, `FIX-n` rows go back to the same builder, two retries. | the builder seat, the orchestrator | behaviour | intent 4, D187 |
| REQ-2060 | `features.reportGate` (`experimental-off`, `openHours` 12, `scope` `run`): `hooks/claude-code/report-gate.cjs`, a `Stop` hook. While a run is open (a file in a `<paths.runs>/<key>/` folder written in the last `openHours`, the foreground guard's reading) or always with `scope: "project"`, the session's last message must carry a `Track: <TRACK>` line (the label, a colon, a track word; `## Track:` and `**Track:**` included) and a `Phases:` line; a missing one is `decision: block` with a reason that names REQ-2007 and the missing line, tells the session to send one more message that begins with the two lines, and, for a turn that ran no pipeline work, to repeat the run's header as it stands. The message is `last_assistant_message`; without it, the transcript's last assistant message read from the file's last 512 KB: every trailing assistant line that shares the last line's `message.id`, joined in order, sidechain lines skipped. `stop_hook_active` true, the key off, no open run, an untrusted profile, nothing to read (no message and no transcript) or a failure passes; a missing `foreground-guard.cjs` is one stderr line. Copied, never armed: the `Stop` entry is in the settings block, the adapter doc, hooks/README and FEATURES. | the session as it ends | behaviour | intent 2, D188 |
| REQ-2061 | The texts state the header rule first: the full skill names `size-task` and the `Track:` line in its opening paragraph; the router's step 1 picks `<key>`, writes `Base: <git rev-parse HEAD>` to state.md before any edit (every `--since <base>` of the run is that commit), writes the brief as the task text **verbatim** under `Human:` and `Size hint:` when the task arrives as text (so the paths it names stay named for `test-edit-check`), writes the sizer's `Track:` line to state.md, and says the run never ends without `Track:` and `Phases:`, a run done in the session without a seat included. The seat rule stands first among the router's rules: FIX, ADDITIVE and FULL always dispatch the builder, and a run that edited production source without a seat writes `2 run (orchestrator — SEAT RULE BROKEN)`. On FIX only a dependency, a permission key or a protected path escalates. The sizer's JSON carries the `trackLine` the router writes. | the orchestrator | behaviour | intent 2, D188, D191 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2056a | REQ-2056 | assert | four `**Finding n:**` items with `Expected:`; two `**Incident n:**`; numbered bold items each with an "<x> expects" phrase; two `**Part n:**` | `size-task --no-repo` | `SIZE: FIX — 4 enumerated findings, each with its expected behaviour or a reproduction: the list is the plan, no planner`, `load: references/track-fix.md`, exit 4; FIX for each of the other three |
| AC-2056b | REQ-2056 | assert | one finding; two numbered items with no expected behaviour | `size` | SMALL; SMALL; `findingsOf(...).list` false |
| AC-2056c | REQ-2056 | assert | the finding list with `Size hint: SMALL`; a new bounded context; a new dependency; a permission key; a protected path | `size` | SMALL; FULL; ADDITIVE; ADDITIVE; ADDITIVE |
| AC-2056d | REQ-2056 | assert | a repository with `src/modules/accounts`, `src/modules/recurring-rules`, `src/modules/webhooks`, `src/core`, `src/api`, `src/report`; a brief naming "the accounts" and "the recurring rules" twice each | `size({ repo })` | `repoModules` lists the six; `moduleOf('src/modules/accounts/service.ts')` is `accounts` and `moduleOf('src/modules/index.ts')` is `src`; ADDITIVE `2 modules named (accounts, recurring-rules), limit 1`; one module named twice is SMALL |
| AC-2056e | REQ-2056 | assert | one mention each; backticks and a path; `report` and `core` in prose; `src/report/sum.ts` | `size({ repo })` | no module; `accounts, webhooks`; no module; `report` |
| AC-2056f | REQ-2056 | assert | the finding list naming webhooks and accounts; the CLI in the repository; `--no-repo`; `--repo` from elsewhere; a missing folder | `size`, `size-task` | FIX `touches accounts, webhooks`, `trackLine`, `findings` 4; JSON `modules` from the project root, exit 1; SMALL exit 0; exit 1; no modules |
| AC-2057a | REQ-2057 | assert | a committed repository; one line changed in `test/core/core.test.ts` | `test-edit-check --since HEAD`; with `--text` naming the file | `UNNAMED-TEST: test/core/core.test.ts (1 line(s) removed or changed; the brief does not name it)`, `TEST-EDITS: 1 … 1 refused` with the HEAD note, exit 1; `NAMED-TEST:` exit 0 |
| AC-2057b | REQ-2057 | assert | nothing changed; a line added to an unnamed test and a new test file | the same, `--json` | `no existing test file changed`; `extended` one entry, `added` one, `unnamed` empty, exit 0 |
| AC-2057c | REQ-2057 | assert | a deleted test the brief names; no `--since`; an unknown flag; a bad base | the same | `DELETED-TEST:` exit 1; exit 2 three times; the script is in the `pipeline` group; `render` and `exitCode` on a read |
| AC-2058a | REQ-2058 | assert | `track-fix.md` | read | the plan rule, the four checks, `tests added:`, the four auditors, `skipped (FIX: domain not named)`, `no auditor domain named`, the reviewer, `MERGE-READY`, `orchestrator verdict`, the header example, `none (FIX: no human-only change)`, `full-pipeline.md`, `sizing.md`, `PLAN-PATH`, `none (FIX)`, `Base:`, `RENAMED-TEST:`, `HELPER-EDITED:`, `not configured`, one run per session, "One auditor runs when a finding names its domain" and not "At least one runs", the tester `only`, under 8 KB |
| AC-2058b | REQ-2058 | assert | the router, the skill, the sizer, a `--smart` install | read, `prefix-check` | the router's FIX row names the playbook and `4` FIX; the skill names it; `LOAD.FIX`, `EXIT.FIX` 4, `Track: FIX` exit 4, `Track: ADDITIVE` exit 1; the playbook and `report-gate.cjs` install; the playbook is under a quarter of `full-pipeline.md` |
| AC-2059a | REQ-2059 | assert | the registry and template; the three lines plus `WEAK: test/a.test.ts passes`; plus `; WEAK: 2`; no WEAK; `; WEAK: 0`; `refuseWeak: false`; `stop_hook_active` | `decide` | `refuseWeak` true; blocked naming REQ-2059 and `fail at the base`, twice; passes; passes; passes; passes |
| AC-2059b | REQ-2059 | assert | the three playbooks, the router, the skill, the builder persona, the adapter doc, hooks/README, FEATURES | read | each playbook, the router and the skill call the `WEAK:` line a refusal and name `test-edit-check`; the persona names `refuseWeak` and `tests added:`; the three docs name `refuseWeak` |
| AC-2060a | REQ-2060 | assert | the registry and template | read | `reportGate` `{ state: experimental-off, openHours: 12, scope: run }`, experiment §31 |
| AC-2060b | REQ-2060 | assert | scope `project`; a last message with no header; only `Track:`; the header; a bold header; `Track: SMALL-equivalent`; `Track: none of the above` | `decide` | blocked naming REQ-2007, `Track: <TRACK>` and `Phases:`; blocked, the reason does not say Track is missing; passes; passes; passes; blocked |
| AC-2060c | REQ-2060 | assert | scope `run`; no run folder; a run folder written now; the header; a run 13 hours old; `stop_hook_active`; the key off; no settings; no input | `decide` | passes; blocked naming the file; passes; passes; passes; passes; passes; passes |
| AC-2060d | REQ-2060 | assert | a transcript whose last assistant entry carries the header, and one that does not; a missing file | `lastAssistantMessage`, `decide` | the header text; passes; blocked; `''` |
| AC-2060e | REQ-2060 | assert | an installed project, committed, the key on with scope `project` | the hook as a process | `decision: block` on `done`, nothing on the header; the settings block has the `Stop` entry; the adapter doc, hooks/README and FEATURES carry it |
| AC-2061a | REQ-2061 | assert | the skill's text before its first section; the router | read | `size-task.mjs --brief` and the `Track:` rule; step 1 writes the line into state.md now, `Base: <git rev-parse HEAD>`, the brief `**verbatim**`; `FIX, ADDITIVE and FULL always dispatch the builder`; `SEAT RULE BROKEN`; `Never end without them`; the no-seat run; the router under 80 lines and 6 KB; the skill under 400 lines |
| AC-2061b | REQ-2061 | assert | `size('Fix src/report/sum.ts')` | read | `trackLine` is `Track: SMALL — 1 source file named in report, no addition, no dependency` |
| AC-2056g | REQ-2056 | assert | a bed-shaped repository with `src/lib/format`, `packages/billing/src`, `apps/web`; briefs with a sentence-final module word, a file basename `src/report/cli.ts`, "Note:" twice beside `budgets`, dotted event names, two URLs, "the migrations table", "a new migration", two plain names twice, a route segment and a backtick span | `size({ repo })`, `repoModules`, `nameForms` | `billing` and `web` are modules, `format` and `lib` are not; SMALL for each false-ADDITIVE brief; ADDITIVE for the new migration; `accounts, payments` from two plain mentions each; `accounts, webhooks` from the route and the span; `statuses` → `status`, `categories` → `category`, `news` and `bus` unchanged |
| AC-2056h | REQ-2056 | assert | one numbered bold item with `Expected:` and one without; acceptance criteria under an "Expected behaviour" heading; `### Finding n` headings with `Expected:`; numbered items with "<x> expects" and "should read"; "verified … measured" with no expected phrase | `size`, `findingsOf` | SMALL; SMALL; FIX; FIX; FIX; 0 findings; the sizer source carries no bed-specific phrase |
| AC-2057d | REQ-2057 | assert | a committed test folder; a deleted fixture, a `git mv` of a test, a named test that lost a case, three helper or fixture edits, a rewrapped import with a new case; then the work committed | `test-edit-check --since <base> --text`; `--since HEAD`; `--since <base>` | `DELETED-TEST: test/fixtures/del.json`; `RENAMED-TEST: … — move it back`; `NAMED-TEST: … 1 test case(s) were removed`; three `HELPER-EDITED:`; `EXTENDED: … 1 import line(s) rewrapped, no test case removed; allowed`; no `UNNAMED-TEST`; `TEST-EDITS: 7 … 3 refused`, exit 1; after the commit `--since HEAD` exits 0 with the note and `--since <base>` still exits 1; `removedImportLines` true for import lines only |
| AC-2059c | REQ-2059 | assert | bite-check's own lines and prose with `WEAK:`; `refuseWeak` `"false"`, `0`, `false`; a hand-back whose bite line is `bite-check: no test files changed since <base>` | `WEAK_LINE`, `decide` | the three bite-check shapes match, the four prose lines do not; each off value passes and the default blocks; the no-change line satisfies the gate |
| AC-2060f | REQ-2060 | assert | a transcript over 512 KB whose last message is three assistant lines sharing `message.id` followed by a sidechain line; an empty `last_assistant_message`; `## Track:` with `**Phases**:`; `Track FIX` without a colon; a message `done` | `lastAssistantMessage`, `decide` | the three lines joined, the sidechain skipped; passes; passes; blocked; the reason says "Send one more message that begins with" and "repeat the header", not "and end with it" |

## Expected effect and measurement

Written before the run; the measurement is EXPERIMENTS §31, batch `fifth-01` (B reused from third-01, E reused from
fourth-01, E-smart on the default install). The before rows are in §31.

| Change | Expected | Keep rule |
|---|---|---|
| REQ-2056 | `SIZE:` reads FIX on the bed's finding lists and ADDITIVE on T35; the smart arm loads one playbook and does not escalate after the builder | `SIZE:` agrees with the final `Track:` in at least 80 percent of cells; 0 cells with a final track below `SIZE:` (§31 row) |
| REQ-2058 | a FIX cell reads the router and `track-fix.md` (16,012 bytes before the first dispatch) and not the full playbook; the common FIX cell runs one seat | `full-pipeline.md` read in no FIX cell that did not escalate; E-smart cost at most 0.9 times E and 1.3 times B; solved at least 49 of 50; seats per FIX cell: the builder, an auditor in at most 15 of 50, the reviewer in at most 15 of 50, the tester in at most 10 of 50 |
| REQ-2057 | no diff changes an unnamed test file without the report naming it | at most 1 of 50 E-smart cells flagged by the tampering rule (fourth-01 E: 1) |
| REQ-2059 | the builder's weak tests are fixed in the dispatch that wrote them | weak assertions at most 1.5 per run |
| REQ-2060, REQ-2061 | every report opens with `Track:` | at least 45 of 50 reports; with the gate armed, 50 of 50 |

## API contract

No API contract — two free checks, one hook, one playbook, three text changes and a key inside an existing key.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-17 | pipeline-smart REQ-2051, "exit 1 for the rest" | FIX exits 4 and loads `references/track-fix.md`; the rest unchanged | D189 |
| AM-18 | pipeline-cost-5 REQ-2045, AC-2045c "a WEAK line passes the gate" | holds with `refuseWeak: false`; the default refuses it | D187 |
| AM-19 | pipeline-sizing REQ-2008, `moduleOf` | `src/modules/<name>/…` is the module `<name>`, not `modules` | D185 |
| AM-20 | the FIX row of the skill's track table, "2 → 3 → 3b → 4 → 6 → 6.5 → 7" | unchanged as phases; the FIX playbook sizes the seats inside them (the tester for uncovered findings, the auditors the findings name) | D189 |
| AM-21 | pipeline-cost-4 AC-2037d, the default install at most 540,000 bytes | 575,000: measured 563,812 plus 2 percent headroom (main measured 539,272). The harness measure counts `.claude/**` and every `.md`, `.json`, `.txt` and `.yml` file, so the scripts count nothing: the growth is `track-fix.md` (8,058), `report-gate.cjs` under `.claude/hooks`, the FIX section of `sizing.md`, and the hand-back rules in the skill, the two track playbooks, the builder persona and the docs. The skill grew 807 bytes (38,341 to 39,148), read in every default session; the rest loads on demand or never. §29 measured that install bytes do not move cost (the lean install cut them and cost more) and the prefix does; the default install's prefix is 40,962 bytes (`prefix-check`: pointer block 1,814, skill 39,148) | D189, D191 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why count a module from two plain mentions and not one? | REQ-2056 | One mention is prose ("the accounts total"); two is the brief returning to it. A false second module costs a full-playbook load on a SMALL task; a missed one costs an escalation after the builder, which the floor rule already pays for. Layer names never count from prose because they are English words. Answered 23 December 2026 under the autonomy mandate. |
| Q-2 | Why refuse a WEAK hand-back in the hook instead of leaving the re-dispatch to the orchestrator? | REQ-2059 | The seat that wrote the test holds its context; a re-dispatch pays the prefix again and fourth-01 shows the line was reported and the weak count stayed at 1.74. The key stays experimental-off; the refusal is the default shape of the gate once a person arms it. Answered 23 December 2026 under the autonomy mandate. |
| Q-3 | Why one auditor set by domain on FIX and not the four? | REQ-2058 | The findings name their domain; the cells that ran four auditors cost 2.4 to 4.5 USD and solved no more than the cells that ran one. ADDITIVE keeps all four (its read surfaces are unknown). The §31 keep rule reads the result. Answered 23 December 2026 under the autonomy mandate. |
| Q-4 | Why a hook for the header and not only text? | REQ-2060 | The rule was in the text and 25 to 34 of 50 runs ended without it. A `Stop` hook reaches every ending. It ships off, like every hook, and the text change (REQ-2061) carries the default install. Answered 23 December 2026 under the autonomy mandate. |

## Decision log

Kit decision ids continue the kit's own sequence (D183 was the last, `specs/pipeline-cost-5.spec.md`). The rows are
also appended to `DECISIONS.md`.

| Id | Decision | Why |
|---|---|---|
| D184 | `size-task` reads a verified finding list (two or more enumerated findings with their expected behaviour) as FIX: the list is the plan, no planner. | The third bed is finding lists; the sizer read SMALL on 8 of 10 and every smart cell would have escalated after the builder. |
| D185 | `size-task` counts the repository's module directories the brief uses by name (`--repo`, default the project root); `track-check` reads a nested modules folder's children as the modules. | The briefs name 3 to 6 modules by name and almost no path; `src/modules/*` read as one module hid every cross-module diff. |
| D186 | `test-edit-check`, a free check in the hand-back on every track; an unnamed edit is restored or named in the report. | The T44 miss in eleven cells across every arm was a two-line edit of an unnamed test. |
| D187 | A WEAK hand-back is refused (`refuseWeak`, default true inside the off key), and the playbooks say so. | Reporting the line left 1.74 weak assertions per run; the seat that wrote the test fixes it cheapest. |
| D188 | `features.reportGate`, experimental-off, a `Stop` hook for the header; the texts state the rule first. | 25 to 34 of 50 runs per arm ended without the line the harness reads. |
| D189 | FIX gets a steps-only playbook: the finding list as the board, the tester for uncovered findings only, the auditors the findings name, the reviewer, the pack on a human-only change. | FIX is the bed's shape; four auditors cost 2.4 to 4.5 USD for the same solved rate; the tester ran in 2 of 50 cells at 49 of 50. |
| D190 | On FIX one auditor runs only when a finding names its domain and no added test asserts that rule, and the reviewer only after an auditor finding or a retried hand-back; the builder, tester and reviewer personas accept `PLAN-PATH none (FIX)`; `test-edit-check` reads a test folder as the grader does (deleted fixtures, renames, helpers, rewrapped imports, lost cases) and the texts say an unnamed test edit is a miss whatever the report says. | The cold read of the first draft: a faithful FIX run on T39 dispatched 4 to 6 seats against fourth-01 E's one, so the playbook would fail its own keep rule; the builder persona refused a dispatch without plan.md, which is how fourth-01 runs came to build in the session; the first check flagged helpers the grader tolerates and missed fixture deletions it punishes. |
| D191 | The router pins `Base: <git rev-parse HEAD>` in state.md before any edit and writes a text task into the brief verbatim; a module mention needs a directory form or two on-disk words, a numbered bold item is a finding only with its own expected phrase, and the seat rule stands first with a `SEAT RULE BROKEN` line for a seatless run. | `--since <base>` was defined nowhere, so after a builder commit both checks measured nothing; the brief rewritten from the template dropped the paths the task named; 25 realistic SMALL briefs read ADDITIVE on a sentence-final word, a file basename or a URL; the first router still sanctioned the seatless run. |
| D192 | fifth-01 read (2026-12-24): `--smart` is not the default. E-smart 46 of 50 at 1.44 USD against E 50 of 50 at 1.05 and B 48 at 0.75; ratio over E 1.37 [1.13, 1.61]; weak assertions 3.10 per run; `SIZE:` agreement 84 percent with one cell below; `Track:` in 48 of 50; tampering 0. §31 reads `drop` for the default; the flag stays a named experimental choice for one fix round. | The keep rules were written in §31 and read as written; the shape rules held, the cost and quality rules did not. |
| D193 | The fix round, sizer first: `size-task` does not count a module a finding names as an addition (fifth-01 sent 36 of 50 cells to ADDITIVE or FULL where E ran 9, and planner cells cost 2.25 USD against 0.95); the router keeps SMALL and FIX work in the session and dispatches the builder on ADDITIVE and FULL only (delegation-01 read that shape at no saving on SMALL, so it is the second lever, not the first). A second miss on the §31 rules removes the router and the flag. | The orchestrator cost fell to 0.27 USD per run and the seats rose to 1.17: 47 of 50 cells dispatched the builder (E 17) and 19 the planner (E 1); the sizer sent 36 of 50 cells to ADDITIVE or FULL (E ran 9). |
| D194 | The hand-back check in the skill refuses a `WEAK:` hand-back on every install, hook or no hook; `refuseWeak` inside the hand-back gate stays as the hook form. | 154 of the 155 weak assertions in the E-smart arm are in cells that dispatched the builder; the gate was not armed, so the refusal never ran. |
