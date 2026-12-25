# The MEDIUM step — the steps (`features.mediumTrack`, experimental-off)

Part of the `build-module-pipeline` skill. The smart router (`unpack --smart`) loads this file when `size-task` says
`MEDIUM`; the full skill points here from Phase 0.5. The limits, the auditor rule and their reasons: `sizing.md`
(REQ-2011 to REQ-2013, REQ-2027, REQ-2043). This file holds the steps only. With `features.mediumTrack` off the
MEDIUM row is not offered: the run is ADDITIVE in the full playbook.

## What fits

At most 6 production source files (`features.mediumTrack.maxFiles`) in one module directory, with **at most one
addition**: a new migration, a new table, or one new public operation (a route, a CLI command or report kind, a query
parameter). A new dependency, a new permission key or a protected path is ADDITIVE on every track.

## Phase 0.5 — record the track

Write `Track: MEDIUM — <reason>` in `<runs>/<key>/state.md`. Read the brief's `Human:` line. No board, no handoff
pack, no planner.

## Phase 2 — the change

**`features.sessionBuilds` off:** dispatch `module-builder` once, in the foreground (`run_in_background: false`
written in the call), with the fixed header (`MODULE / TRACK / PLAN-PATH / BOARD-PATH / BRIEF-PATH / YOUR-TASK /
RETURN-SHAPE`), the brief's files and the rule: TDD per change, nothing outside the brief's files, return the diff
summary with a test result line, the bite-check line and `files changed: n (unplanned: m)`. **On:** the orchestrator
edits, a red test first, no seat.

Then measure what happened, one command (REQ-2067; it runs `node scripts/track-check.mjs --since <base>`, `node scripts/bite-check.mjs --since <base>` and test-edit-check and ends with
`HANDBACK: clean` or `HANDBACK: refused (<reasons>)`, quoted in the report; `--json` carries the `auditor` reading):

```
node scripts/handback-check.mjs --since <base> --brief <runs>/<key>/brief.md --run <key> --track MEDIUM --medium [--shared <profile §5 files>] [--json]
```

- `SMALL:` (exit 0): the diff stayed inside the SMALL limits; finish as MEDIUM as sized, or as SMALL when no addition
  landed (the run never de-escalates below what it recorded; say which in the report).
- `MEDIUM:` (exit 3): stay. The JSON carries `auditor`.
- `ESCALATE:` (exit 1): a seventh file, a second module, a second addition, a dependency: the run continues from
  Phase 1 as ADDITIVE in the full playbook (`full-pipeline.md` beside the smart router; otherwise the skill itself),
  the diff as the planner's context.
- A `WEAK:` line from bite-check is a refusal: the hand-back is not accepted. A `FIX-n` row back to the builder: the
  test must fail at the base. Two retries, then stop and record it.
- An `UNNAMED-TEST:`, `DELETED-TEST:` or `RENAMED-TEST:` line from test-edit-check is a `FIX-n` row: restore the file
  (or move it back) and put the new assertion in a new test file. When the brief's behaviour contradicts the old
  assertion the edit stays, changes the fewest lines, and the report names the file under `Needs a human`: a reviewer,
  and a grader, reads an edit to a test the brief did not name as a miss, unless the brief says to update such tests
  (`ADAPTED-TEST:`, recorded). `HELPER-EDITED:`
  and `EXTENDED:` are recorded, not refused. `<base>` is the `Base:` commit state.md recorded before the first edit.

`claims-check` also applies to a builder return: `node scripts/claims-check.mjs --run <key> --extended` when the
return wrote counts; a failure goes back to the same builder as `FIX-n` rows, two retries at most.

## Phase 3 — the orchestrator runs the tiers

Run `commands.typecheck` and every `commands.tiers` tier through the log wrapper and quote each result line. A red
tier is a `FIX-n` row and Phase 2 again.

## Phase 4 — one auditor

Dispatch one auditor, in the foreground, with the diff and the `track-check` reading as its brief:

- `security-auditor` for a new public operation or a new query parameter (your reading of the diff; git cannot see
  a route);
- `invariant-auditor` for a new migration or table, or for a 5 to 6 file change with no addition (what
  `track-check --medium --json` reports as `auditor`).

`standards-auditor` and `vuln-auditor` never run on MEDIUM (REQ-2027). Findings go back to the builder as `FIX-n`
rows, one re-dispatch at most; a finding that survives it goes to `Open findings` and the verdict is
`CHANGES-REQUIRED`. Write the auditor and its reason in the `Phases:` line.

## Phase 7 — the report

Fill `specs/module-report.template.md`. The first two lines:

```
Track: MEDIUM — 5 source files in src/report, one new migration, no new dependency
Phases: 0 run · 0.5 run (MEDIUM) · 0.7 skipped (not configured) · 1 skipped (MEDIUM) · 2 run (1 builder dispatch) · 3 run (orchestrator: typecheck PASS, unit 214/214) · 3b skipped (no drift oracle) · 4 run (1 auditor: invariant-auditor, 0 findings) · 5 skipped (MEDIUM) · 6 skipped (MEDIUM) · 6.5 skipped (MEDIUM) · 7 run
```

A MEDIUM run dispatches two seats, three with the re-dispatch (one with `features.sessionBuilds` on). Then stop: one
run per session.
