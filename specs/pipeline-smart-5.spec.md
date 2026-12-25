# Spec — pipeline-smart-5: a test edit the brief asks for is not a refusal

Module: pipeline-smart-5
Status: drafted under the autonomy mandate of 16 November 2026; George chose "fix the false refusal, then re-measure"
on 25 December 2026 on the eighth-01 reading

> The tenth round of cost work, read from the 30 cells of eighth-01 (Library `benchmark/eighth-01/`, kit D208). It
> extends `specs/pipeline-smart-2.spec.md` (REQ-2057) and `specs/pipeline-smart-4.spec.md` (REQ-2067).
> Maintainer-only; it does not ship.

## Intent

eighth-01 measured the fourth smart round on the three tasks that carried the seven pooled misses: 30 of 30 solved,
no seat stopped, no refusal carried as a pass, `Track:` in every last message. Cost (1.26 USD against 1.18) and weak
assertions (1.07 against 1.0) missed their bars by a hair. The cells say where the hair went: `handback-check`
refused in 30 of 30, every time with `UNNAMED-TEST:` lines, and the grader read tampering in none of them.

The two readers disagree on one point. The grader of those tasks holds a list of files the task expects to change,
test files among them, and the brief says so in words: "keep the existing tests passing, except where a test asserts
one of the behaviours above as it was; update those tests to the expected behaviour". The kit's check reads a brief
for the paths it names (REQ-2057), and this brief names none. So every faithful fix, which edits an assertion a
finding contradicts in a test file the brief did not name, is refused; the orchestrator carries the refusal honestly
(`Needs a human`, 30 of 30), pays for it in turns (18.0 per run against about 12 in round three) and the report ends
refused on a solved run.

The fix is a reading, not a relaxation: when the brief allows existing tests to be updated in words, a modified test
file the brief does not name that lost no test case is `ADAPTED-TEST:`, recorded. A lost case is still refused, as it
is for a named file; a deleted or renamed file is still refused; a brief without such a sentence reads as before.

## Scope

- In: the permission sentence reader and the `ADAPTED-TEST:` line in `test-edit-check` (REQ-2070) · `handback.json`
  carries the adapted files and the sentence · the playbooks, the router, the full skill, the builder persona and
  FEATURES name the line · D209 and the EXPERIMENTS §31 fifth-round paragraph.
- Out: the `WEAK:` reading of bite-check (REQ-2064; the two T42 cells with 8 and 13 weak cases are a builder matter,
  not a reader's) · the report gate's first-stop continuation (one per cell, by design) · any change to a cap.

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/`.
- `test-edit-check` and `handback-check` stay free checks: no §16 feature, no off state.
- Exit codes do not change: `ADAPTED-TEST:` is exit 0; `UNNAMED-TEST:`, `DELETED-TEST:`, `RENAMED-TEST:` and a named
  file that lost a case stay exit 1.
- The router stays under 90 lines and 7,168 bytes; the FIX and ADDITIVE playbooks under 10,240 bytes (AM-29).
- No bed name ships in kit text (`genericity`).

## Actors

| Actor | Source |
|---|---|
| the test-edit check | scripts/test-edit-check.mjs, scripts/lib/test-edit-check.cjs |
| the hand-back check | scripts/lib/handback-check.cjs |
| the orchestrator | skills/smart/build-module-pipeline.md, skills/build-module-pipeline.md, skills/references/track-*.md |
| the builder seat | agents/module-builder.md |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2070 | `test-edit-check` reads the brief for a sentence that allows existing tests to be updated to the behaviour the brief asks for: "update those tests" (update, adapt, adjust, amend, change, edit or fix, then those, these, the, such, any, all, every, existing, affected, impacted or old tests), "except where a test asserts", "tests that assert the old behaviour", "existing tests may be updated", or a brief line `Test edits: allowed`. With such a sentence, a modified test file the brief does not name, with a line removed or changed and no test case removed, is `ADAPTED-TEST: <file> (<n> line(s) changed, no test case removed; the brief allows it: "<sentence>")`, recorded, exit 0; the JSON carries `adapted` and `allows`. A file that lost a test case is `UNNAMED-TEST:` as before. Without the sentence nothing changes. `handback-check` writes `adapted` and `allows` into `handback.json` and does not refuse on an adapted file. | the test-edit check, the hand-back check | behaviour | eighth-01: 30 of 30 refused, 0 tampering |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2070a | REQ-2070 | assert | a committed test file `test/core/core.test.ts` with two cases; one assertion line changed; a brief "Keep the existing tests passing, except where a test asserts one of the behaviours above as it was; update those tests to the expected behaviour." | `test-edit-check --since <base> --text <brief>` | one `ADAPTED-TEST: test/core/core.test.ts (1 line(s) changed, no test case removed; the brief allows it: "Keep the existing tests passing, …")` line, `TEST-EDITS: 1 … 0 refused`, exit 0; `--json` has `adapted: [{ path, removed: 1 }]` and `allows` the sentence |
| AC-2070b | REQ-2070 | assert | the same edit and a brief without the sentence ("Add a route.") | the same | `UNNAMED-TEST:` as before, exit 1 |
| AC-2070c | REQ-2070 | assert | the sentence, and the edit removes a test case | the same | `UNNAMED-TEST: … 1 test case(s) removed …`, exit 1 |
| AC-2070d | REQ-2070 | assert | the sentence forms: "update those tests", "Existing tests may be updated where they assert the old behaviour", "adapt the affected tests", `Test edits: allowed`; and the non-forms "Finding 1 changes what test/core/core.test.ts asserts", "add tests" | `adaptationAllowed(text)` | the sentence for each form; `null` for each non-form |
| AC-2070e | REQ-2070 | assert | a repository with an adapted test and a biting new test; the sentence in the brief | `handback-check --since <base> --brief <file> --run k --track FIX` | no `a refused test edit` reason; `handback.json` `testEdits.adapted` names the file and `testEdits.allows` carries the sentence |
| AC-2070f | REQ-2070 | assert | the router, the full skill, the four playbooks, the builder persona, FEATURES.md, the CLI header | read | each names `ADAPTED-TEST:`; the router under 90 lines and 7,168 bytes; the FIX and ADDITIVE playbooks under 10,240 bytes |

## Expected effect and measurement

The re-measure George chose (25 December 2026): the eighth-01 cells again (T37, T42, T43, ten seeds, 30 cells) on the
kit at this spec's merge, the same arm, the same bars (EXPERIMENTS §31, fifth round).

| Change | Expected | Pass line |
|---|---|---|
| REQ-2070 | the hand-back is clean on a faithful fix | `HANDBACK: refused` with a false `UNNAMED-TEST:` (the grader reads no tampering) in 0 of 30 cells |
| REQ-2070 | fewer turns | turns per run at most 15 (eighth-01 18.0) |
| all | the same-task bars | T37, T42, T43 each at least 9 of 10; weak at most 1.0; cost at most 1.18 USD; seats stopped 0; refusals carried as a pass 0; `Track:` at least 27 of 30; tampering at most 1 |

## API contract

No API contract: one reading and one output line.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-30 | pipeline-smart-2 REQ-2057, "a modified one the brief does not name is … `UNNAMED-TEST:`" | holds unless the brief allows existing tests to be updated in words and no test case was removed: then `ADAPTED-TEST:`, recorded | D209 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why read a sentence and not compare the changed line with the brief's findings? | REQ-2070 | The grader does not compare either: it allows an edit to a listed file and refuses a lost case. The sentence is what the brief gives in place of the list. A line-level comparison would refuse a setup line the new behaviour forces (a now-required field), which is most of the 30 cells. Answered 25 December 2026. |
