# The FIX path — remediation from a verified finding list, the steps

Part of the `build-module-pipeline` skill. The smart router (`unpack --smart`) loads this file when `size-task` says
`FIX`; the full skill points here from Phase 0.5. The track rules and their reasons: `sizing.md`, `tracks-and-scope.md`
(REQ-2003, REQ-2023, REQ-2056 to REQ-2058). This file holds the steps only.

## What fits

A list of two or more findings, incidents or defects, each reproduced or measured, each with its expected behaviour
stated. **The list is the plan**, so no planner runs. The diff may cross modules: a finding names where the system is
wrong, not a module to build. One finding that turns out to need a decision about *what to build*, a new dependency, a
new permission key or a protected path is rule 2: the run continues from Phase 1 as ADDITIVE in the full playbook
(`full-pipeline.md` beside the smart router; otherwise the skill itself), the diff as the planner's context.

## Phase 0.5 — record the track

Write `Track: FIX — <n> findings, <where>` in `<runs>/<key>/state.md` and open `<boards>/<key>.md` with one `FIX-n`
row per finding (`PLANNED`, Cites = the finding's number, Test-seed = its expected behaviour). Read the brief's
`Human:` line. No handoff pack unless Phase 7 says so.

## Phase 2 — the change

Dispatch `module-builder` in the foreground with the fixed header (`MODULE / TRACK / PLAN-PATH / BOARD-PATH /
YOUR-TASK / RETURN-SHAPE`), the board path and the rows of this batch (at most `features.builderBatch.rows`, default
five; off → one dispatch for the list), the ordered finding list **last**. The rule for the builder: one red test per
finding first, written as the expected behaviour reads; then the smallest change that turns it green; nothing outside
the files the findings touch; an existing test that asserts the old behaviour is changed only where a finding names
that behaviour, and the change is named in the return. It returns the diff summary with a test result line, the
bite-check line, `files changed: n (unplanned: m)` and `tests added: <files>`.

Then the hand-back check, before any other seat:

```
node scripts/claims-check.mjs --run <key> --extended        # when the return wrote counts
node scripts/bite-check.mjs --since <base>
node scripts/test-edit-check.mjs --since <base> --brief <runs>/<key>/brief.md
node scripts/track-check.mjs --since <base>                  # the reading, not a gate: FIX admits several modules
```

- A `WEAK:` line is a refusal: the hand-back is not accepted. Paste the `WEAK:` lines back to the same builder as
  `FIX-n` rows (the test must fail at the base), re-dispatch now; two retries, then stop and record it.
- An `UNNAMED-TEST:` line (a line removed or changed in an existing test file the brief does not name) is a `FIX-n`
  row: restore the file and put the new assertion in a new test file, unless a finding's expected behaviour
  contradicts the old assertion; then keep the edit, name the file and the finding in the report under `Needs a human`.
  A `DELETED-TEST:` line is always restored.
- An unplanned file in `files changed:` without a reason is a `FIX-n` row (REQ-2036). The patch is the smallest that
  makes the expected behaviour hold; a refactor beside a fix is a `SPLIT` finding, not a change.
- A new dependency, a permission key or a protected path in the diff: rule 2, the full playbook from Phase 1.

## Phase 3 — the tiers

Run `commands.typecheck` and every `commands.tiers` tier through the log wrapper and quote each result line. A red
tier is a `FIX-n` row and Phase 2 again. Then compare the builder's `tests added:` list with the findings: dispatch
`module-tester` once, in the foreground, **only** for the findings whose expected behaviour no added test asserts,
with those findings as its brief; it extends, never rewrites. Every finding covered → `3 run (orchestrator: typecheck
PASS, unit n/n; tester skipped: every finding has its test)`.

## Phase 3b — drift

The profile's §14 drift oracles when the project has them; otherwise `3b skipped (no drift oracle)`.

## Phase 4 — the auditor the findings name

Dispatch, in one message, the auditors whose domain the finding list names, and no other (REQ-2058):

| The findings are about | Auditor |
|---|---|
| authorization, a secret, an open route, input handling, a signature | `security-auditor` |
| a balance, a state transition, a constraint, a retry, a lost or duplicated row, a count | `invariant-auditor` |
| the project's conventions, its error catalogue, its documents against the code | `standards-auditor` |
| a vulnerability class (injection, traversal, a dependency advisory) | `vuln-auditor` |

At least one runs. Each gets the diff, the finding list and the `track-check` reading. Findings go back to the
builder as `FIX-n` rows, one re-dispatch at most (the hand-back check again); a finding that survives it goes to
`Open findings` and the verdict is `CHANGES-REQUIRED`. The auditors that did not run: `skipped (FIX: domain not named)`.

## Phase 6 — review

Dispatch `module-reviewer` with the diff ref, the board and the auditor findings; it writes `review-pass<n>.md` and
returns `MERGE-READY` or `CHANGES-REQUIRED`. `CHANGES-REQUIRED` is the loop-back of the full playbook: consolidate,
`FIX-n` rows, the builder once more, then Phase 3 and the touched auditor again. The same blocker twice → stop.

## Phase 6.5 — the behavioural gate

Per profile §14; without the capability, `6.5 skipped (no behavioural suite)`, recorded, never a pass.

## Phase 7 — the report

Close the board: every `FIX-n` row `DONE` with its test as evidence, or `DEFERRED→<registry-id>` with the reason that
rule (1) to (3) of *Fix in-run* allows. Write the handoff pack only when a human-only change exists (a protected doc,
a tracker flip, a ruling); otherwise the report says `none (FIX: no human-only change)`. Fill
`specs/module-report.template.md`. The first two lines:

```
Track: FIX — 4 findings with expected behaviour, in jobs and webhooks
Phases: 0 skipped (FIX) · 0.5 run (FIX) · 0.7 skipped (FIX) · 1 skipped (FIX: the list is the plan) · 2 run (1 builder dispatch) · 3 run (orchestrator: typecheck PASS, unit 318/318; tester skipped: every finding has its test) · 3b skipped (no drift oracle) · 4 run (1 auditor: invariant-auditor, 0 findings) · 5 skipped (FIX) · 6 run (reviewer: MERGE-READY) · 6.5 skipped (no behavioural suite) · 7 run
```

Stage files by name; a plain commit message. Then stop: one run per session.
