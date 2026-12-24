# Spec — pipeline-smart-3: the fix round after fifth-01 (the brief verbatim, the ADDITIVE playbook, bite-check per test case)

Module: pipeline-smart-3
Status: drafted under the autonomy mandate of 16 November 2026; George chose "one fix round, then re-measure" on 24 December 2026 (the card on the fifth-01 result)

> The eighth round of cost work, read from fifth-01 (Library `benchmark/fifth-01/`, kit decisions D192 to D194) and
> delegation-01 (D195, D196). It extends `specs/pipeline-smart.spec.md` (REQ-2051 to REQ-2055),
> `specs/pipeline-smart-2.spec.md` (REQ-2056 to REQ-2061) and `specs/pipeline-cost-4.spec.md` (REQ-2035).
> Maintainer-only; it does not ship.

## Intent

fifth-01 read `--smart` at 46 of 50 and 1.44 USD per run against E's 50 of 50 at 1.05 and B's 48 at 0.75. The prefix
cut held (the orchestrator cost 0.27 USD per run against 0.61); the run cost more because the work moved to seats,
and the tests the seats wrote were weaker. The cells say why:

1. **The orchestrator sized its own brief.** The router told it to write the task text verbatim; in 14 of 50 cells it
   wrote a summary with `Size hint: full` of its own, and the sizer obeyed the hint (reading order rule 1). On the
   raw bed prompts the sizer reads FIX on 9 of 10. Two more cells wrote `MEDIUM`; 12 wrote nothing the sizer could
   read and got SMALL on "no source file named".
2. **ADDITIVE loads the whole pipeline.** 22 cells read ADDITIVE (E ran 7) and the router sent each to
   `full-pipeline.md`: planner, builder, tester, four auditors, docs, reviewer. Cells with a planner cost 2.25 USD,
   without 0.95.
3. **bite-check reads a file, the grader reads a case.** bite-check ran in 48 cells and printed `WEAK:` in 4; the
   grader counted 3.10 weak assertions per run (E 1.74), 154 of 155 in cells that dispatched the builder. A file with
   one biting case and four passing ones exits non-zero at the base and reads as clean.
4. **No selective test command.** On the bed the profile has no `commands.affected`, so a run that forgot `--command`
   got `bite-check: not configured` (delegation-01 read the same on ledger-api, D196).

The readings behind each row:

| Reading | Value | Source |
|---|---|---|
| `SIZE:` lines in E-smart cells | 14 "the brief's Size hint: line says FULL", 2 MEDIUM, 12 "no source file named", 4 FIX, the rest named modules | results/fifth-01 record.json `sizeLine` |
| The sizer on the ten raw prompts with `--repo testbed/ledger-xl` | FIX 9, T35 ADDITIVE | this spec's drafting, 24 Dec |
| Cost per cell by seats | builder only 0.47 to 1.5 (mean 0.9); planner and auditors 1.5 to 4.44 | results/fifth-01 per-seat costs |
| `full-pipeline.md` loads | 18 cells (13 ADDITIVE, 4 FULL, 1 SMALL) | fifth-01 report |
| bite-check `WEAK:` lines against grader weak cases | 4 cells against most cells | results/fifth-01 transcripts, grader |
| Session builds on SMALL | no saving (delegation-01, T14 0.41 USD either way) | Library `benchmark/delegation-01/` |

## Scope

- In: the brief rule and the unattended hint (REQ-2062) · the ADDITIVE playbook on the smart install (REQ-2063) ·
  bite-check per test case and the derived test command (REQ-2064) · the EXPERIMENTS §31 third-round rows.
- Out: the default install (the full skill keeps the full playbook on ADDITIVE; D198) · session builds on SMALL
  (delegation-01 read no saving; D193 is amended) · the hooks · the track limits · the explorers removal (D195, its
  own PR).

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/`.
- `size-task` and `bite-check` stay free checks: no §16 feature, no off state; neither writes a file.
- The size is a floor (REQ-2003); nothing de-escalates. A hint set aside is a hint not read, never a lower track than
  the evidence: the evidence is read as if the hint were absent.
- The router stays under 80 lines and 6 KB; the ADDITIVE playbook under 8 KB; the full skill under 400 lines.
- `bite-check`'s per-file lines and its JSON `weak` and `bite` lists keep their shape; the case lines and `weakCases`
  are added beside them.

## Actors

| Actor | Source |
|---|---|
| the orchestrator | skills/smart/build-module-pipeline.md, skills/references/track-additive.md |
| the sizer | scripts/lib/size-task.cjs |
| the hand-back check | scripts/bite-check.mjs, scripts/lib/bite-check.cjs, hooks/claude-code/handback-gate.cjs |
| the builder, tester and reviewer seats | agents/module-builder.md, agents/module-tester.md, agents/module-reviewer.md |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2062 | The router's step 1 writes a text task into brief.md with a heredoc, whole and verbatim, never a summary, with `Size hint: <the task's own hint, else none>` and never a size of the orchestrator's own. `size-task` sets a `Track:` or `Size hint:` line aside when the brief reads `Human: none` **and** carries its own evidence (a finding list, a named file or module, a bounded-context signal or an addition): the evidence is read as if the hint were absent, the reason and `trackLine` say `hint <WORD> set aside`, and the JSON carries `hintSetAside: true`. With a human available, or with no evidence, the hint wins as before. | the orchestrator, the sizer | rule, reading | fifth-01 finding 1 |
| REQ-2063 | `skills/references/track-additive.md`, a steps-only playbook under 8 KB, installed in every install: Phase 0.5 (the router's `Track:` line, `Base:`, the board); Phase 1 the planner **only** when a decision about what to build is open, else the brief's rows go on the board and `1 skipped (ADDITIVE: the brief is the plan)`; Phase 2 the builder with `PLAN-PATH none (ADDITIVE)` and the brief last; the hand-back check with the four commands and the `WEAK:` refusal; Phase 3 the tiers and the tester only for uncovered rows; Phase 4 **one** auditor by the domain the change touches; Phase 5 docs only for an uncovered document oracle; Phase 6 the orchestrator's verdict unless a finding or a retry; the header example. `size-task` loads it for ADDITIVE (`LOAD.ADDITIVE`, exit 1 unchanged); the router's table has an ADDITIVE row pointing at it and sends SMALL and MEDIUM escalations there; the full skill names it; the builder, tester and reviewer personas accept `PLAN-PATH none (ADDITIVE)`. The default install's full skill keeps the full playbook on ADDITIVE. | the orchestrator, the seats | playbook, text | fifth-01 finding 2 |
| REQ-2064 | `bite-check` runs each changed test file at the base with the TAP reporter when the command is a node test run (`--test` as its own argument and no `--test-reporter`: `tapCommand`). When the base run fails and its output holds TAP case lines, every top-level case that passes at the base, and that the base's own version of the file does not already hold by name, is `WEAK: <file> › <case> passes at <base>`; the `BITE:` line's `WEAK: <n>` counts weak files plus weak cases, and exit is 1 when either is above zero. Output that is not TAP keeps the per-file reading. The JSON adds `weakCases: [{ file, name }]` and `cases: { <file>: { total, weak } }`. Without `--command` and without §16 `commands.affected`, the CLI derives the command from `commands.tier` (its `{tier}` the first of `commands.tiers`, else `unit`) or the package.json `test` script when that script runs `node --test`: the file patterns after `--test` are replaced by `{files}` and the derivation is named on stderr; otherwise `not configured` as before. The hand-back gate's `WEAK_LINE` reads the case shape. | the hand-back check | reading, CLI | fifth-01 findings 3 and 4 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2062a | REQ-2062 | assert | `Human: none` + `Size hint: full` + the T37-shaped finding list naming two modules | `size({ repo })` | FIX; reason ends `the Size hint: line says FULL, set aside: Human: none and the brief carries its own evidence`; `trackLine` ends `hint FULL set aside`; `hintSetAside` true; `load` the FIX playbook; exit 4 |
| AC-2062b | REQ-2062 | assert | `Human: none` + `Size hint: FULL` + prose with no evidence; `Human: available` + the hint + the list; the hint alone (no Human line) + a file | `size` | FULL (the hint stands, `hintSetAside` false); FULL; ADDITIVE as before (AC-2051b) |
| AC-2062c | REQ-2062 | assert | `Human: none` + `Track: MEDIUM` + one named file | `size`, `size-task --text` | SMALL with `hint MEDIUM set aside` in the `SIZE:` line, exit 0; the floor holds (REQ-2003 unchanged) |
| AC-2062d | REQ-2062 | assert | the router | read | `heredoc`, `verbatim` and `whole`, `never a summary`, `Size hint: <the task's own hint, else none>`, `REQ-2062`, `set aside` |
| AC-2063a | REQ-2063 | assert | `track-additive.md` | read | under 8 KB; `the brief is the plan`, `none (ADDITIVE)`, `only` before the planner, `bite-check.mjs --since <base>`, `test-edit-check`, `track-check`, `WEAK:` refusal, `tests added:`, the four auditor names, `domain not touched`, `orchestrator verdict`, `MERGE-READY`, `none (ADDITIVE: no human-only change)`, the `Track: ADDITIVE` header example, `full-pipeline.md` for a new bounded context |
| AC-2063b | REQ-2063 | assert | the router, the full skill, the sizer, the three personas, a `--smart` install and a default install | read, `unpack` | the router's ADDITIVE row names the playbook and the SMALL row escalates to it; `FULL`, `PLATFORM`, `RULINGS` keep `full-pipeline.md`; the full skill names `track-additive.md` and keeps its ADDITIVE row ("all of them"); `LOAD.ADDITIVE`; `Track: ADDITIVE` exit 1 with `load: references/track-additive.md`; each persona reads `none (ADDITIVE)`; both installs carry the playbook; the installed default SKILL.md does not point at it from its track table |
| AC-2064a | REQ-2064 | assert | `node --test {files}`; a command with `--test-reporter=spec`; `vitest run {files}`; `npm test` | `tapCommand` | the TAP reporter inserted after `--test`; unchanged; unchanged; unchanged |
| AC-2064b | REQ-2064 | assert | TAP with a passing case, a parent with a passing and a failing subtest, a skipped case | `parseTap` | four cases, the parent flagged, the skipped one absent; prose returns null |
| AC-2064c | REQ-2064 | assert | the test repository; an added test file with one case that fails at HEAD and one that passes | `bite-check --since HEAD --command "node --test {files}"`, `--json` | `WEAK: t/mixed.test.mjs › passes already passes at HEAD`, `BITE: 1 test file(s) fail at HEAD; WEAK: 1`, exit 1; JSON `weak` empty, `bite` the file, `weakCases` one, `cases` total 2 weak 1 |
| AC-2064d | REQ-2064 | assert | the committed test `t/base.test.mjs` given a new failing case beside its old passing one | the same | no WEAK line (the old case is held at the base), `BITE: 1 test file(s) fail at HEAD`, exit 0 |
| AC-2064e | REQ-2064 | assert | an injected `spawn` returning exit 1 with no TAP | `check` | per-file reading, `weakCases` empty, `cases` empty |
| AC-2064f | REQ-2064 | assert | the test repository with a package.json whose `test` script is `node --test 't/**/*.test.mjs'` and no profile; a `commands.tier` `node --test --test-name-pattern x {tier}` with tiers; a `vitest` script | `bite-check --since HEAD` without `--command`; `commandFromScript` | the derived command named on stderr and the check runs; `node --test --test-name-pattern x {files}`; null and `not configured` exit 2 |
| AC-2064g | REQ-2064 | assert | the gate's `WEAK_LINE`; the playbooks and the router | read | `WEAK: test/a.test.ts › refuses a viewer passes at abc123` matches; each playbook calls a `WEAK:` line a refusal and `track-additive.md` and the router name the test case |

## Expected effect and measurement

Written before the run; the measurement is EXPERIMENTS §31, batch `sixth-01` (B and E reused, E-smart at this spec's
merge commit on the default install). The before rows are in §31 under "Third round".

| Change | Expected | Keep rule |
|---|---|---|
| REQ-2062 | no E-smart cell records `SIZE: FULL — the brief's Size hint`; `SIZE:` reads FIX or ADDITIVE on every bed prompt | at most 2 of 50 cells with a `Size hint` reason; `SIZE:` agrees with the final `Track:` in at least 80 percent |
| REQ-2063 | an ADDITIVE cell runs the builder and at most one auditor; planner dispatches fall from 19 to at most 5 of 50 | `full-pipeline.md` read in no cell below FULL; planner at most 5 of 50; cost at most 1.0 times E (1.05) and 1.4 times B (0.75) |
| REQ-2064 | the hand-back refuses the weak cases the grader would count | weak assertions at most 1.7 per run (E 1.74); `bite-check: not configured` in 0 cells |
| all | solved holds | at least 49 of 50 |

## API contract

No API contract: one reading rule, one playbook, one check extension, three text changes.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-22 | pipeline-smart REQ-2051, "a hint line wins" | wins with a human available or with no evidence; set aside on `Human: none` with evidence | D197 |
| AM-23 | pipeline-smart-2 D193, "the router keeps SMALL and FIX work in the session" | not done: delegation-01 read no saving from session builds on SMALL (T14 0.41 USD either way) and weak assertions rose (1.90 against 1.20); the builder stays the seat on SMALL. The fix round is REQ-2062 to REQ-2064 instead | D198 |
| AM-24 | the skill's ADDITIVE row, "Keep all four auditors" | unchanged on the default install; the smart install's ADDITIVE playbook runs one auditor by domain, measured by §31 | D198 |
| AM-25 | pipeline-cost-4 REQ-2035, "a file whose run exits 0 at the base is WEAK" | holds; a case that passes at the base inside a failing file is WEAK too, when the output is TAP | D199 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why set the hint aside only on `Human: none`? | REQ-2062 | With a human available the hint is the human's (D147: the brief raises the track). Unattended, nobody but the orchestrator wrote it, and fifth-01 shows it wrote `full` on a FIX list 14 times. Answered 24 December 2026 under the autonomy mandate. |
| Q-2 | Why not a smaller SMALL: the session builds? | REQ-2063 | delegation-01 measured it: no saving on SMALL and more weak tests. The lever fifth-01 points at is the ADDITIVE cell (planner and four auditors), not the SMALL cell. Answered 24 December 2026. |
| Q-3 | Why read the base file's text for an old case instead of running the base version? | REQ-2064 | A second run per modified file doubles the check's cost; a case name present in the base file is the old case in every shape the grader counts (it counts added files only). Answered 24 December 2026. |

## Decision log

Kit decision ids continue the kit's own sequence (D196 was the last, `specs/pipeline-cost-5.spec.md`). The rows are
also appended to `DECISIONS.md`.

| Id | Decision | Why |
|---|---|---|
| D197 | The router pastes the task whole with `Size hint: none` unless the task carries one; `size-task` sets a hint aside on `Human: none` when the brief carries its own evidence. | 14 of 50 fifth-01 cells read FULL from a hint the orchestrator wrote itself; the raw prompts read FIX on 9 of 10. |
| D198 | The smart install gets an ADDITIVE playbook (planner only for an open decision, one auditor by domain); the default install's ADDITIVE row is unchanged; the session-builds half of D193 is not done. | 22 ADDITIVE cells loaded the whole pipeline; cells with a planner cost 2.25 USD against 0.95; delegation-01 read no saving from session builds. |
| D199 | `bite-check` reads TAP cases and names each one that passes at the base; without a selective command it derives one from the project's `node --test` script. | The grader counts cases and read 3.10 per run while the per-file check printed WEAK in 4 cells; the bed has no `commands.affected`. |
