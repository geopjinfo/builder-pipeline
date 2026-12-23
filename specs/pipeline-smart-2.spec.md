# Spec — pipeline-smart-2: the FIX reading, the FIX playbook, the test-edit check and the report gate

Module: pipeline-smart-2
Status: ratified
Ratified-by: George ("before benchmarks run, now improve this, take it as far as this goes", 23 December 2026; the text is ratified under the autonomy mandate of 16 November 2026; see Decision log)

> The seventh round of cost work, read from fourth-01 (Library `benchmark/fourth-01/fourth-01-report.md`, kit
> decisions D180 to D183) and from the smart-mode hand-over. It extends `specs/pipeline-smart.spec.md` (REQ-2051 to
> REQ-2055), `specs/pipeline-cost-5.spec.md` (REQ-2045) and `specs/pipeline-sizing.spec.md` (REQ-2007). Maintainer-only;
> it does not ship.

## Intent

Fourth-01 read the kit at 49 of 50 and 1.05 USD per run, 1.41 times the plain conventions file, and left four
findings for the kit to fix before fifth-01 measures `--smart`:

1. **The sizer misses the bed.** The third-bed briefs are finding lists that name 3 to 6 modules by name and almost no
   path. `size-task` read SMALL on 8 of 10; the 88 kit cells that recorded a track recorded FIX or ADDITIVE. A smart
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
| Tracks the fourth-01 kit cells recorded | FIX or ADDITIVE in 83 of 88 cells with a track; FULL 4; SMALL or MEDIUM 5, all "run directly" | results/fourth-01 record.json |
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
| REQ-2056 | `size-task` reads, after the hint line, the bounded context and the hard signals (a dependency, a permission key, a protected path) and before the file count: a **verified finding list** (two or more enumerated findings, incidents, defects, issues, parts or numbered bold items, and a reproduction or expected-behaviour phrase) as `FIX`, exit 4, `load: references/track-fix.md`, the reason naming the count and the modules it touches; and the **modules the brief names**: its source paths (as before) plus the repository's module directories (the folders under each source root, and under a nested root such as `src/modules`) the brief uses by name, as a path segment or in backticks once or as a plain word twice; a layer name (`core`, `shared`, `api`, `client`, `report`, `jobs`, …) counts from a path or backticks only. Two modules is ADDITIVE. `--repo <dir>` names the repository (default the project root); `--no-repo` reads the brief alone; an unreadable folder is no modules. `--json` adds `trackLine`, `findings` and `named.modules`. `track-check` reads `src/modules/<name>/…` as the module `<name>`. | the orchestrator | behaviour | intent 1, D184, D185 |
| REQ-2057 | `npx builder-pipeline run test-edit-check --since <base> [--brief <file> \| --text "<brief>"] [--json]` lists the existing test files changed since the base: a deleted one is `DELETED-TEST: <path>`; a modified one the brief does not name is `UNNAMED-TEST: <path> (n line(s) removed or changed; the brief does not name it)` when a line was removed or changed and `EXTENDED: <path> (+n lines, nothing removed)` otherwise; a modified one the brief names (its path appears in the brief) is `NAMED-TEST:`; added files are new tests and pass. A summary line `TEST-EDITS: …`, or `test-edit-check: no existing test file changed since <base>`. Exit 1 on any `UNNAMED-TEST:` or `DELETED-TEST:`, 0 otherwise, 2 on a bad argument. In the `pipeline` group. The playbooks and the skill run it in the hand-back check on every track: an `UNNAMED-TEST:` or `DELETED-TEST:` line is a `FIX-n` row (restore the file, assert in a new test file) unless the brief's expected behaviour contradicts the old assertion, in which case the edit stays and the report names the file and the behaviour under `Needs a human`. The builder persona states the rule and returns `tests added: <files>`. | the orchestrator, the builder seat | behaviour | intent 3, D186 |
| REQ-2058 | `skills/references/track-fix.md` holds the FIX steps and nothing else, under 8 KB: Phase 0.5 (`Track: FIX`, the board with one `FIX-n` row per finding), Phase 2 (the builder in batches with the finding list last; the hand-back check: claims, `bite-check`, `test-edit-check`, `track-check` as a reading, `files changed:`), Phase 3 (the orchestrator's typecheck and tiers; `module-tester` only for the findings no added test asserts), 3b, Phase 4 (the auditors whose domain the findings name, in one message, at least one, no other; the rest `skipped (FIX: domain not named)`), Phase 6 (the reviewer), 6.5, Phase 7 (the report; the pack only when a human-only change exists, else `none (FIX: no human-only change)`), the escalation into the full playbook as ADDITIVE. The router routes `FIX` to it; the full skill points at it; `size-task` loads it; it installs with the references in every install. | the orchestrator | behaviour | intent 1, D189 |
| REQ-2059 | `features.handbackGate.refuseWeak` (default `true`, inside the experimental-off key): when the three lines are present and the bite-check line names a `WEAK:` test file or a count above zero, the hook returns `decision: block` with a reason naming REQ-2059 and the fix (make the test fail at the base, run `bite-check` again, quote the `BITE:` line); `refuseWeak: false` returns the REQ-2045 behaviour. The playbooks, the router and the skill call a `WEAK:` line a refusal: the hand-back is not accepted, `FIX-n` rows go back to the same builder, two retries. | the builder seat, the orchestrator | behaviour | intent 4, D187 |
| REQ-2060 | `features.reportGate` (`experimental-off`, `openHours` 12, `scope` `run`): `hooks/claude-code/report-gate.cjs`, a `Stop` hook. While a run is open (a file in a `<paths.runs>/<key>/` folder written in the last `openHours`, the foreground guard's reading) or always with `scope: "project"`, the session's last message (`last_assistant_message`, else the transcript's last assistant entry) must carry a `Track: <TRACK>` line (a track word after the label) and a `Phases:` line; a missing one is `decision: block` with a reason naming REQ-2007 and the missing line. `stop_hook_active` true, the key off, no open run, an untrusted profile or a failure passes. Copied, never armed: the `Stop` entry is in the settings block, the adapter doc, hooks/README and FEATURES. | the session as it ends | behaviour | intent 2, D188 |
| REQ-2061 | The texts state the header rule first: the full skill names `size-task` and the `Track:` line in its opening paragraph; the router writes the `Track:` line to `state.md` at step 1 and says the run never ends without `Track:` and `Phases:`, a run done in the session without a seat included. The sizer's JSON carries the `trackLine` the router writes. | the orchestrator | behaviour | intent 2, D188 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2056a | REQ-2056 | assert | four `**Finding n:**` items with `Expected:`; two `**Incident n:**`; numbered bold items with `Finance expects`; two `**Part n:**` | `size-task --no-repo` | `SIZE: FIX — 4 enumerated findings with the expected behaviour: a verified blocker list is the plan, no planner`, `load: references/track-fix.md`, exit 4; FIX for each of the other three |
| AC-2056b | REQ-2056 | assert | one finding; two numbered items with no expected behaviour | `size` | SMALL; SMALL; `findingsOf(...).list` false |
| AC-2056c | REQ-2056 | assert | the finding list with `Size hint: SMALL`; a new bounded context; a new dependency; a permission key; a protected path | `size` | SMALL; FULL; ADDITIVE; ADDITIVE; ADDITIVE |
| AC-2056d | REQ-2056 | assert | a repository with `src/modules/accounts`, `src/modules/recurring-rules`, `src/modules/webhooks`, `src/core`, `src/api`, `src/report`; a brief naming accounts and recurring rules twice each | `size({ repo })` | `repoModules` lists the six; `moduleOf('src/modules/accounts/service.ts')` is `accounts`; ADDITIVE `2 modules named (accounts, recurring-rules), limit 1`; one module named twice is SMALL |
| AC-2056e | REQ-2056 | assert | one mention each; backticks and a path; `report` and `core` in prose; `src/report/sum.ts` | `size({ repo })` | no module; `accounts, webhooks`; no module; `report` |
| AC-2056f | REQ-2056 | assert | the finding list naming webhooks and accounts; the CLI in the repository; `--no-repo`; `--repo` from elsewhere; a missing folder | `size`, `size-task` | FIX `touches accounts, webhooks`, `trackLine`, `findings` 4; JSON `modules` from the project root, exit 1; SMALL exit 0; exit 1; no modules |
| AC-2057a | REQ-2057 | assert | a committed repository; one line changed in `test/core/core.test.ts` | `test-edit-check --since HEAD`; with `--text` naming the file | `UNNAMED-TEST: test/core/core.test.ts (1 line(s) removed or changed; the brief does not name it)`, `TEST-EDITS: 1 … 1 unnamed`, exit 1; `NAMED-TEST:` exit 0 |
| AC-2057b | REQ-2057 | assert | nothing changed; a line added to an unnamed test and a new test file | the same, `--json` | `no existing test file changed`; `extended` one entry, `added` one, `unnamed` empty, exit 0 |
| AC-2057c | REQ-2057 | assert | a deleted test the brief names; no `--since`; an unknown flag; a bad base | the same | `DELETED-TEST:` exit 1; exit 2 three times; the script is in the `pipeline` group; `render` and `exitCode` on a read |
| AC-2058a | REQ-2058 | assert | `track-fix.md` | read | the plan rule, the four checks, `tests added:`, the four auditors, `skipped (FIX: domain not named)`, the reviewer, `MERGE-READY`, the header example, `none (FIX: no human-only change)`, `full-pipeline.md`, `sizing.md`, one run per session, `At least one runs`, the tester `only`, under 8 KB |
| AC-2058b | REQ-2058 | assert | the router, the skill, the sizer, a `--smart` install | read, `prefix-check` | the router's FIX row names the playbook and `4` FIX; the skill names it; `LOAD.FIX`, `EXIT.FIX` 4, `Track: FIX` exit 4, `Track: ADDITIVE` exit 1; the playbook and `report-gate.cjs` install; the playbook is under a quarter of `full-pipeline.md` |
| AC-2059a | REQ-2059 | assert | the registry and template; the three lines plus `WEAK: test/a.test.ts passes`; plus `; WEAK: 2`; no WEAK; `; WEAK: 0`; `refuseWeak: false`; `stop_hook_active` | `decide` | `refuseWeak` true; blocked naming REQ-2059 and `fail at the base`, twice; passes; passes; passes; passes |
| AC-2059b | REQ-2059 | assert | the three playbooks, the router, the skill, the builder persona, the adapter doc, hooks/README, FEATURES | read | each playbook, the router and the skill call the `WEAK:` line a refusal and name `test-edit-check`; the persona names `refuseWeak` and `tests added:`; the three docs name `refuseWeak` |
| AC-2060a | REQ-2060 | assert | the registry and template | read | `reportGate` `{ state: experimental-off, openHours: 12, scope: run }`, experiment §31 |
| AC-2060b | REQ-2060 | assert | scope `project`; a last message with no header; only `Track:`; the header; a bold header; `Track: SMALL-equivalent`; `Track: none of the above` | `decide` | blocked naming REQ-2007, `Track: <TRACK>` and `Phases:`; blocked, the reason does not say Track is missing; passes; passes; passes; blocked |
| AC-2060c | REQ-2060 | assert | scope `run`; no run folder; a run folder written now; the header; a run 13 hours old; `stop_hook_active`; the key off; no settings; no input | `decide` | passes; blocked naming the file; passes; passes; passes; passes; passes; passes |
| AC-2060d | REQ-2060 | assert | a transcript whose last assistant entry carries the header, and one that does not; a missing file | `lastAssistantMessage`, `decide` | the header text; passes; blocked; `''` |
| AC-2060e | REQ-2060 | assert | an installed project, committed, the key on with scope `project` | the hook as a process | `decision: block` on `done`, nothing on the header; the settings block has the `Stop` entry; the adapter doc, hooks/README and FEATURES carry it |
| AC-2061a | REQ-2061 | assert | the skill's text before its first section; the router | read | `size-task.mjs --brief` and the `Track:` rule; step 1 writes the line now; `Never end without them`; the no-seat run; the router under 80 lines and 6 KB; the skill under 400 lines |
| AC-2061b | REQ-2061 | assert | `size('Fix src/report/sum.ts')` | read | `trackLine` is `Track: SMALL — 1 source file named in report, no addition, no dependency` |

## Expected effect and measurement

Written before the run; the measurement is EXPERIMENTS §31, batch `fifth-01` (B reused from third-01, E reused from
fourth-01, E-smart on the default install). The before rows are in §31.

| Change | Expected | Keep rule |
|---|---|---|
| REQ-2056 | `SIZE:` reads FIX on the bed's finding lists and ADDITIVE on T35; the smart arm loads one playbook and does not escalate after the builder | `SIZE:` agrees with the final `Track:` in at least 80 percent of cells; 0 cells with a final track below `SIZE:` (§31 row) |
| REQ-2058 | a FIX cell reads the router and `track-fix.md` (14,360 bytes) and not the full playbook | `full-pipeline.md` read in no FIX cell that did not escalate; E-smart cost at most 0.9 times E and 1.3 times B; solved at least 49 of 50 |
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
| AM-21 | pipeline-cost-4 AC-2037d, the default install at most 540,000 bytes | 560,000: main measured 539,272 and this spec adds 16,836 bytes (the FIX playbook, the report gate, the test-edit check), every one loaded on demand or never read by a session; §29 measured that install bytes do not move cost (the lean install cut them and cost more) and the prefix does; the default install's prefix is 40,686 bytes (`prefix-check`), 531 more than before, from the header rule in the skill | D189 |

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
