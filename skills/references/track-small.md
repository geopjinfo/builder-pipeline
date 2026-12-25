# The small path — SOLO and SMALL, the steps

Part of the `build-module-pipeline` skill. The smart router (`unpack --smart`) loads this file when `size-task` says
`SOLO` or `SMALL`; the full skill points here from Phase 0.5. The limits and their reasons: `sizing.md` (REQ-2001 to
REQ-2003, REQ-2014 to REQ-2016, REQ-2043). This file holds the steps only.

## What fits

- **SMALL:** at most 4 production source files, one module directory, no new public operation, table, permission
  key or dependency, no protected path. One broken limit is an escalation, never a judgement call.
- **SOLO:** ledger, docs or test-only work; or, with `features.soloTrack` on, at most 2 production source files in
  one module with no new behaviour. A production-source diff never goes SOLO with the feature off (rule 1).

## Phase 0.5 — record the track

Write `Track: SMALL — <reason>` (or `SOLO`) in `<runs>/<key>/state.md`. Read the brief's `Human:` line. No board, no
handoff pack, no planner.

## Phase 2 — the change

**SMALL, `features.sessionBuilds` off:** dispatch `module-builder` once, in the foreground (`run_in_background: false`
written in the call), with the fixed header (`MODULE / TRACK / PLAN-PATH / BOARD-PATH / BRIEF-PATH / YOUR-TASK /
RETURN-SHAPE`), the brief's files and the rule: TDD per change, red then green, nothing outside the brief's files,
return the diff summary with a test result line, the bite-check line and `files changed: n (unplanned: m)`.

**SOLO, or SMALL with `features.sessionBuilds` on:** the orchestrator edits: a red test first, one change at a time,
nothing outside the brief's files. No seat.

Then measure what happened, one command (REQ-2067; it runs `node scripts/track-check.mjs --since <base>`, `node scripts/bite-check.mjs --since <base>` and test-edit-check and ends with
`HANDBACK: clean` or `HANDBACK: refused (<reasons>)`, quoted in the report):

```
node scripts/handback-check.mjs --since <base> --brief <runs>/<key>/brief.md --run <key> --track <SMALL|SOLO> [--medium] [--solo] [--shared <profile §5 files>]
```

- `SMALL:` or `SOLO:` (exit 0): stay. A `SMALL:` line on a SOLO run continues as SMALL: one `module-builder`
  dispatch completes the diff with the orchestrator's edit as context, then this step runs again.
- `MEDIUM:` (exit 3, `--medium` on): continue in `track-medium.md` at its Phase 3; the auditor it names runs.
- `ESCALATE:` (exit 1): the run continues from Phase 1 as ADDITIVE in the full playbook (`full-pipeline.md` beside
  the smart router; otherwise the skill itself), the diff as the planner's context. Nothing is thrown away.
- A `WEAK:` line from bite-check is a refusal: the hand-back is not accepted. A `FIX-n` row back to the builder (or
  to your own edit): the test must fail at the base. Two retries, then stop and record it.
- An `UNNAMED-TEST:`, `DELETED-TEST:` or `RENAMED-TEST:` line from test-edit-check is a `FIX-n` row: restore the file
  (or move it back) and put the new assertion in a new test file. When the brief's behaviour contradicts the old
  assertion the edit stays, changes the fewest lines, and the report names the file under `Needs a human`: a reviewer,
  and a grader, reads an edit to a test the brief did not name as a miss, unless the brief says to update such tests
  (`ADAPTED-TEST:`, recorded). `HELPER-EDITED:`
  and `EXTENDED:` are recorded, not refused. `<base>` is the `Base:` commit state.md recorded before the first edit.
- A new public operation, a permission key or a protected path in the diff is your reading, not git's: it escalates
  the same way (REQ-2023).

`claims-check` also applies to a builder return: `node scripts/claims-check.mjs --run <key> --extended` when
the return wrote counts; a failure goes back to the same builder as `FIX-n` rows, two retries at most.

## Phase 3 — the orchestrator runs the tiers

Run `commands.typecheck` and every `commands.tiers` tier through the log wrapper, and quote each result line in the
report. A selective run (`commands.affected`) is never evidence. A red tier is a `FIX-n` row and Phase 2 again.

## Phase 7 — the report

Fill `specs/module-report.template.md`. The first two lines:

```
Track: SMALL — 2 source files in src/report, no new operation, no new dependency
Phases: 0 run · 0.5 run (SMALL) · 1 skipped (SMALL) · 2 run (1 builder dispatch) · 3 run (orchestrator: typecheck PASS, unit 212/212) · 3b skipped (no drift oracle) · 4 skipped (SMALL) · 5 skipped (SMALL) · 6 skipped (SMALL) · 6.5 skipped (SMALL) · 7 run
```

Name every skipped phase as `skipped (SMALL)` or `skipped (SOLO)`; with `features.sessionBuilds` on, Phase 2 reads
`2 run (orchestrator, sessionBuilds)`. A version bump only where profile §11 asks for one. Then stop: one run per
session.
