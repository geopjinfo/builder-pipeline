# The ADDITIVE path on the smart install — a new field or operation on an existing module, the steps

Part of the `build-module-pipeline` skill. The smart router loads this file when `size-task` says `ADDITIVE`
(specs/pipeline-smart-3.spec.md REQ-2063, D198); `--no-smart` keeps the full playbook. The track rules and their
reasons: `sizing.md`, `tracks-and-scope.md` (REQ-2003, REQ-2023).

## What fits

A new field, a new operation, a new table or a new migration on a module that exists, or a change that touches two or
more modules without a new bounded context. A new bounded context is FULL: read `full-pipeline.md` instead. A new
dependency, a new permission key or a protected path stays ADDITIVE and is a `Needs a human` row when the brief does
not grant it.

## Phase 0.5 — record the track and the base

The `Track:` line is the one the router wrote at step 1; do not rewrite it. State.md holds `Base: <git rev-parse HEAD>`,
taken before any edit: every `--since <base>` below is that commit. Open `<boards>/<key>.md` in the format of
`<boards>/README.md`. The brief's `Human:` line sets the unattended mode.

## Phase 1 — plan only when a decision about what to build is open

Read the brief once. The brief is the plan when it names the field or operation, its shape (the input, the output, the
error) and the modules it touches: write its rows into the board's `## P2 — Code` table yourself (Task, Cites =
`brief: <paragraph or item>`, Test-seed = the behaviour as the brief states it) and write `1 skipped (ADDITIVE: the
brief is the plan)`. Dispatch `module-planner` once, in the foreground, **only** when the brief leaves a decision about
what to build open: the shape of the operation, which module owns the change, or a contract the profile's oracles
(§3) do not settle. It writes `<runs>/<key>/plan.md` and returns a triaged blocker list; a blocker that needs a human
is a `Needs a human` row with the assumption taken, and the run continues.

With `features.planApproval` on, `node scripts/plan-approve.mjs <key> --check` runs before the builder: exit `1` stops
it until a person runs `node scripts/plan-approve.mjs <key> --by <name>` (`Human: none`: a `Needs a human` row,
plan approval); exit `3` → record `planApproval: not configured`, go on (REQ-2076).

## Phase 2 — the change

Dispatch `module-builder` in the foreground, `run_in_background: false` written in the call, with the fixed header
(`MODULE / TRACK / PLAN-PATH / BOARD-PATH / BRIEF-PATH / YOUR-TASK / RETURN-SHAPE`). `PLAN-PATH` is the plan.md path when
Phase 1 ran, else `none (ADDITIVE)`: the board rows and `BRIEF-PATH` (the builder opens it first) are the plan. Paste
the brief whole, last in the dispatch, only when the seat cannot read `<runs>`; never a summary, never a shell
placeholder. One dispatch (with `features.builderBatch` on, batches of its `rows`). Give the builder the seven rules of
the FIX path: one red test per row first, written as the
behaviour reads, then the smallest change that turns it green; touch only the files the rows need and the documents
that describe the changed behaviour (`files changed:` with the reason `brief: documentation`); never rename, move or
delete a test file, and in an existing test change only the assertion lines the brief contradicts; use every identifier,
path, status and message the brief quotes literally, never improved (a hand-back that chose another wording is a `FIX-n`
row, REQ-2069); keep the existing not-found and public-route decisions ahead of a new guard; read a convention or budget
document the brief names before the change; return a test result line, the bite-check line,
`files changed: n (unplanned: m)` and `tests added: <files>`.

The hand-back check, before any other seat: `claims-check` only when the return wrote counts, then the one hand-back
command (REQ-2067):

```
node scripts/claims-check.mjs --run <key> --extended
node scripts/handback-check.mjs --since <base> --brief <runs>/<key>/brief.md --run <key> --track ADDITIVE [--command "<test command> {files}"]   # without --command it reads §16 commands.affected, else the project's node --test script
```

It runs `node scripts/bite-check.mjs --since <base>`, test-edit-check and track-check in one process, writes `<runs>/<key>/handback.json` and `walk.md`,
and ends with `HANDBACK: clean` or `HANDBACK: refused (<reasons>)`. Quote that line in the report; a refusal is never
read as a pass: one literal `Needs a human` row per reason that stays (the three words, never prose). A new
dependency, permission key or protected path in the `TRACK:` reading is a `Needs a human` row.

- A `WEAK:` line is a refusal: the hand-back is not accepted. Every `WEAK:` line names a file or one test case that
  passes at the base. Paste them back to the same builder as `FIX-n` rows (each case must fail at the base
  without the change), re-dispatch now; two retries, then stop and record it. `ADAPTED:` is recorded, not refused.
- A `LITERAL-MISSING:` line names something the brief quotes that the diff does not carry: a `FIX-n` row (REQ-2069).
- `UNNAMED-TEST:`, `DELETED-TEST:` or `RENAMED-TEST:` is a `FIX-n` row: restore the file and put the new assertion in a
  new test file. `ADAPTED-TEST:` (the brief allows the update), `HELPER-EDITED:` and `EXTENDED:` are recorded.
- An unplanned file in `files changed:` without a reason is a `FIX-n` row (REQ-2036).

**The walk (REQ-2068): yours, after `HANDBACK: clean`, no seat.** `walk.md` lists one item per expected-behaviour
sentence of the brief, a sweep marked, and a control item. Do one request or one focused test run per item against the
application as the tests build it, and read the diff for the sentence; a finding with several items gets one run that
asserts them all (one per finding at most). A sweep (`every`, `all`, `no …`, `nothing`) is enumerated from the machine-readable source (the API
document's operations, a schema, a route table), no hand-written exclusion; a batch rule gets one atomicity test (one
bad row, nothing written). The control item sends one request to a URL the application does not route with the
lowest-privilege credential: its status equals the base's (the base's not-found handler, or a `git worktree` of
`<base>`, says which); 401 or 403 there is a `fail`; no HTTP surface: `WALK n: none (no HTTP surface) → — → pass`. A
`fail` is a `FIX-n` row. The report carries a `Walk:` block, one line per item: `WALK n: <command> → <observed> →
pass|fail`; after a refusal that stays, `WALK n: not run (hand-back refused) → — → fail`.

## Phase 3 — the tiers

A tier run is `commands.tier` with `{tier}` replaced by each entry of `commands.tiers`, its output teed to
`<paths.logs>/<key>-<tier>.log`; run `commands.typecheck` the same way and quote each result line. No `commands.tier`
in §16: run the project's test and typecheck scripts once and write `3 run (orchestrator: <command>, no §16
commands)`. A red tier is a `FIX-n` row and Phase 2 again. Then compare `tests added:` with the board rows: dispatch
`module-tester` once, in the foreground, **only** for the rows whose behaviour no added test asserts, with those rows
as its brief and the same `PLAN-PATH`; it extends, never rewrites. Every row covered → `3 run (orchestrator: typecheck
PASS, unit n/n; tester skipped: every row has its test)`.

## Phase 3b — drift

The profile's §14 drift oracles when the project has them; otherwise `3b skipped (no drift oracle)`.

## Phase 4 — the one auditor the change names

One auditor runs when the change touches its domain **and** no added test asserts that domain's rule. A new read or
write operation, a route, a permission or a secret: `security-auditor`. A balance, a state transition, a constraint,
a count or a shared seam: `invariant-auditor`. The project's conventions or its documents against the code:
`standards-auditor`. A vulnerability class: `vuln-auditor`. Pick the first row that applies; the others are `skipped
(ADDITIVE: domain not touched)`. Nothing applies → `4 skipped (ADDITIVE: no auditor domain touched; tiers green)`. It
gets the diff, the board and the `track-check` reading. Its findings go back to the builder as `FIX-n` rows, one
re-dispatch at most (the hand-back check again); a survivor goes to `Open findings` and the verdict is `CHANGES-REQUIRED`.

## Phase 5 — docs

The builder lists the documents it changed under `files changed:`. Dispatch `docs-maintainer` only when the profile's
§14 names a document oracle the change touches and no changed document covers it; otherwise `5 skipped (ADDITIVE:
documents changed by the builder)` or `5 skipped (no document oracle)`.

## Phase 6 — review

The orchestrator writes the verdict itself (`6 run (orchestrator verdict)`), unless an auditor returned a finding or a
hand-back needed a retry: then dispatch `module-reviewer` once with the diff ref, the board and the findings (the same
`PLAN-PATH`); it writes `review-pass<n>.md` and returns `MERGE-READY` or `CHANGES-REQUIRED`: the loop-back (`FIX-n`
rows, the builder once more, Phase 3, the touched auditor). The same blocker twice → stop.

## Phase 6.5 — the behavioural gate

Per profile §14; without the capability, `6.5 skipped (no behavioural suite)`, never a pass.

## Phase 7 — the report

Close the board: every row `DONE` with its test as evidence, or `DEFERRED→<registry-id>`. Write the handoff pack only
when a human-only change exists; otherwise the report says `none (ADDITIVE: no human-only change)`. Fill
`specs/module-report.template.md`. A phase a feature controls is skipped `(not configured)`, never `(ADDITIVE)`. The
first two lines, the `Track:` line verbatim from state.md:

```
Track: ADDITIVE — 2 modules named (notes, webhooks), limit 1
Phases: 0 skipped (not configured) · 0.5 run (ADDITIVE) · 0.7 skipped (not configured) · 1 skipped (ADDITIVE: the brief is the plan) · 2 run (1 builder dispatch) · 3 run (orchestrator: typecheck PASS, unit 318/318; tester skipped: every row has its test) · 3b skipped (no drift oracle) · 4 run (security-auditor: 0 findings) · 5 skipped (ADDITIVE: documents changed by the builder) · 6 run (orchestrator verdict) · 6.5 skipped (no behavioural suite) · 7 run
```
