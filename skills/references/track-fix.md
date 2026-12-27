# The FIX path — remediation from a verified finding list, the steps

Part of the `build-module-pipeline` skill. The smart router (`unpack --smart`) loads this file when `size-task` says
`FIX`; the full skill points here from Phase 0.5. The track rules and their reasons: `sizing.md` (§ *The FIX track*),
`tracks-and-scope.md` (REQ-2003, REQ-2023, REQ-2056 to REQ-2058, D189, D190). This file holds the steps.

## What fits

A list of two or more findings, incidents or defects, each reproduced or measured, each with its expected behaviour
stated. **The list is the plan**, so no planner runs. The diff may cross modules. A finding that needs a decision about
*what to build*, a new dependency, a new permission key or a protected path escalates (track rule 2): the run continues
from Phase 1 as ADDITIVE in the full playbook (`full-pipeline.md` beside the router; else the skill), the diff as the
planner's context.

## Phase 0.5 — record the track and the base

The `Track:` line is the one the router wrote at step 1 (size-task's own line); do not rewrite it. State.md also holds
`Base: <git rev-parse HEAD>`, taken before any edit: every `--since <base>` below is that commit, never HEAD after a
commit. Open `<boards>/<key>.md` in the format of `<boards>/README.md` with one `FIX-n` row per finding in its `## P2 — Code`
table: Task = the finding's title, Cites = `brief: finding n`, Test-seed = its expected behaviour. The brief's `Human:` line sets the unattended mode.

## Phase 2 — the change

Dispatch `module-builder` in the foreground, `run_in_background: false` written in the call, with the fixed header
(`MODULE / TRACK / PLAN-PATH / BOARD-PATH / BRIEF-PATH / YOUR-TASK / RETURN-SHAPE`). `PLAN-PATH` is `none (FIX)`: there
is no plan.md; the board's `FIX-n` rows and `BRIEF-PATH` (the builder opens it first) are the plan. Paste the finding
list whole, last in the dispatch, only when the seat cannot read `<runs>`; never a summary, never a shell placeholder.
One dispatch for the list (with `features.builderBatch` on, batches of its `rows`). Give the builder seven rules: (1)
one red test per finding first, as the expected behaviour reads; (2) the smallest change that turns it green; (3) touch
only the files the findings name and the documents the brief names or that describe the changed behaviour (each listed
in `files changed:` with the reason `brief: documentation`); (4) never rename, move or delete a test file, and in an
existing test change only the assertion lines a finding contradicts, never a `test(` or `it(` case, naming that file
and finding in the return; (5) use every identifier, path, status and message the brief quotes literally, never
improved: a hand-back that says it chose another wording is a `FIX-n` row, not a note (REQ-2069); (6) a guard added to
a route layer keeps the existing not-found and public-route decisions ahead of it, and a convention or budget document
the brief names is read before the change; (7) return a test result line, the bite-check line, `files changed: n
(unplanned: m)` and `tests added: <files>`.

The hand-back check, before any other seat: `claims-check` only when the return wrote counts, then the one hand-back
command (REQ-2067):

```
node scripts/claims-check.mjs --run <key> --extended        # when the return wrote counts into the board
node scripts/handback-check.mjs --since <base> --brief <runs>/<key>/brief.md --run <key> --track FIX [--command "<commands.tier, {tier} = unit> {files}"]
```

It runs `node scripts/bite-check.mjs --since <base>`, `node scripts/test-edit-check.mjs --since <base> --brief <file>`
and `node scripts/track-check.mjs --since <base>` in one process, writes `<runs>/<key>/handback.json` and `walk.md`,
and ends with `HANDBACK: clean` or `HANDBACK: refused (<reasons>)`. Quote that line in the report; a
refusal is never a pass: one literal `Needs a human` row per reason that stays, never prose.

- A `WEAK:` line is a refusal. Paste the `WEAK:` lines back to the same builder as `FIX-n` rows now; two retries,
  then stop and record it. `ADAPTED:` is recorded, not refused.
- A `LITERAL-MISSING:` line names something the brief quotes that the diff does not carry: a `FIX-n` row (REQ-2069).
- `UNNAMED-TEST:`, `DELETED-TEST:` or `RENAMED-TEST:` is a `FIX-n` row: restore the file (or move it back) and put the
  new assertion in a new test file. When a finding's expected behaviour contradicts the old assertion, the edit stays
  and changes the fewest lines; the report names the file under `Needs a human`. When the brief says
  to update such tests, the check reads the edit as `ADAPTED-TEST:` (no case removed), recorded (REQ-2070).
  `HELPER-EDITED:` and `EXTENDED:` are recorded, not refused.
- An unplanned file in `files changed:` without a reason is a `FIX-n` row (REQ-2036); a refactor beside a fix is a
  `SPLIT` finding, not a change.
- A `TRACK: ESCALATE:` line on FIX for files or modules is a reading, not a refusal: those limits do not apply here.
  Only a new dependency, a permission key or a protected path in it is rule 2: the full playbook from Phase 1.

**The walk (REQ-2068): yours, after `HANDBACK: clean`, no seat.** `walk.md` lists one item per expected-behaviour
sentence of the brief, a sweep marked, and a control item. Do one request or one focused test run per item against the
application, and read the diff for the sentence; a finding with several items gets one run that
asserts them all (one per finding at most). A sweep (`every`, `all`, `no …`, `nothing`) is enumerated from the machine-readable source (the API
document's operations, a schema, a route table), no hand-written exclusion; a batch rule gets one atomicity test (one
bad row, nothing written). The control item sends one request to a URL the application does not route with the
lowest-privilege credential: its status equals the base's (the base's not-found handler, or a `git worktree` of
`<base>`, says which); 401 or 403 there is a `fail`; no HTTP surface: `WALK n: none (no HTTP surface) → — → pass`. A
`fail` is a `FIX-n` row. The report carries a `Walk:` block, one line per item: `WALK n: <command> → <observed> →
pass|fail`; after a refusal that stays, `WALK n: not run (hand-back refused) → — → fail`.

## Phase 3 — the tiers

A tier run is `commands.tier` with `{tier}` replaced by each entry of `commands.tiers`, its output teed to
`<paths.logs>/<key>-<tier>.log` (`cmd 2>&1 | tee <log>`); run `commands.typecheck` the same way and quote each result
line. No `commands.tier` in §16: run the project's test and typecheck scripts once and write `3 run (orchestrator:
<command>, no §16 commands)`. A red tier is a `FIX-n` row and Phase 2 again. Then compare the builder's `tests added:`
list with the findings: dispatch `module-tester` once, in the foreground, **only** for the findings whose expected
behaviour no added test asserts, with those findings as its brief and `PLAN-PATH none (FIX)`; it extends, never
rewrites. Every finding covered → `3 run (orchestrator: typecheck PASS, unit n/n; tester skipped: every finding has its test)`.

## Phase 3b — drift

The profile's §14 drift oracles when the project has them; otherwise `3b skipped (no drift oracle)`.

## Phase 4 — the one auditor the findings name, when they name one

One auditor runs when a finding names its domain **and** no added test asserts that domain's rule; otherwise
`4 skipped (FIX: no auditor domain named; tiers green)` (REQ-2058, D190: four auditors cost 2 to 4 times one and
solved no more).

| A finding names | Auditor |
|---|---|
| authorization, a secret, an open route, input handling, a signature | `security-auditor` |
| a balance, a state transition, a constraint, a retry, a lost or duplicated row, a count, a protected or shared seam | `invariant-auditor` |
| the project's conventions, its error catalogue, its documents against the code | `standards-auditor` |
| a vulnerability class (injection, traversal, a dependency advisory) | `vuln-auditor` |

It gets the diff, the finding list and the `track-check` reading. Its findings go back to the builder as `FIX-n`
rows, one re-dispatch at most (the hand-back check again); a survivor goes to `Open findings` and the verdict is
`CHANGES-REQUIRED`. The others: `skipped (FIX: domain not named)`.

## Phase 6 — review

The orchestrator writes the verdict itself, as on SMALL and MEDIUM (`6 run (orchestrator verdict)`), unless an auditor
returned a finding or a hand-back needed a retry: then dispatch `module-reviewer` once with the diff ref, the board and
the auditor findings (`PLAN-PATH none (FIX)`); it writes `review-pass<n>.md` and returns `MERGE-READY` or
`CHANGES-REQUIRED`: the loop-back (`FIX-n` rows, the builder once more, Phase 3, the touched auditor). The same
blocker twice → stop.

## Phase 6.5 — the behavioural gate

Per profile §14; without the capability, `6.5 skipped (no behavioural suite)`, never a pass.

## Phase 7 — the report

Close the board: every `FIX-n` row `DONE` with its test as evidence, or `DEFERRED→<registry-id>` for one of the three
*Fix in-run* reasons only: a permission key or grant, a fenced area, a business rule nobody has stated. Write the handoff pack only when a human-only change exists (a protected doc, a
tracker flip, a ruling); otherwise the report says `none (FIX: no human-only change)`. Fill
`specs/module-report.template.md`. A phase a feature controls is skipped `(not configured)`, never `(FIX)`. The first
two lines, the `Track:` line verbatim from state.md:

```
Track: FIX — 4 enumerated findings, each with its expected behaviour or a reproduction: the list is the plan, no planner; touches jobs, webhooks
Phases: 0 skipped (not configured) · 0.5 run (FIX) · 0.7 skipped (not configured) · 1 skipped (FIX: the list is the plan) · 2 run (1 builder dispatch) · 3 run (orchestrator: typecheck PASS, unit 318/318; tester skipped: every finding has its test) · 3b skipped (no drift oracle) · 4 skipped (FIX: no auditor domain named; tiers green) · 5 skipped (FIX: docs by the builder) · 6 run (orchestrator verdict) · 6.5 skipped (no behavioural suite) · 7 run
```

Stage files by name; a plain commit message. Then stop: one run per session.
