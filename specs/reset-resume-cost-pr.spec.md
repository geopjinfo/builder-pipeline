# Spec — reset-resume-cost-pr: resume at the reset time, one cost line per pull request, the seconds the checks add

Module: reset-resume-cost-pr
Status: drafted under the autonomy mandate of 16 November 2026 and George's standing OK of 28 December 2026 ("take
my standing OK and proceed instruction so nothing waits for me"); lane C3 of the version 3 plan

> Three items of the version 3 plan (https://claude.ai/artifact/WsHEkm98o7a98AnoEvm6Wt, Requirements table,
> plan decisions D214 to D216). It extends `scripts/lib/orch-ratelimit.cjs` (the 429 record),
> `specs/accounts-usage-2.spec.md` (REQ-2048, the reset time a reading carries), `specs/pipeline-cost-4.spec.md`
> (REQ-2035, `bite-check`) and `specs/pipeline-smart-4.spec.md` (REQ-2067, `handback.json`). Maintainer-only; it does
> not ship.

## Intent

Three gaps the peer survey named and the plan took up.

The orchestrator holds every lane after a 429 for a back-off it computes (one minute, doubling, fifteen minutes at
most) and never for the time the service names. A subscription account that hit its five-hour window answers with
`usage_limit` and `resets_at`, so a retry one minute later hits the same wall, and the back-off grows while the
reset time stands written in the seat's own output. The fix reads that time and holds the account until it. The
key stays off until a replay says the retries stop.

Cost is read per time window (`cost-window --since --until`) and per seat. Nobody reads it per pull request, which
is the unit a maintainer thinks in. A run log carries the pull request it ends in; the cost line sums the runs of a
pull request through the readers that exist. A figure a reader cannot price is unmeasurable and says why, never
zero.

The hand-back checks (`bite-check`, `test-edit-check`, `track-check`) run on every builder return. Nobody has
measured the seconds they add to a run. `handback.json` gets the elapsed milliseconds, so the next batch can read a
median and a share without a new instrument.

## Scope

- In: the reset-time reader (`scripts/lib/reset-resume.cjs`), the per-account hold on a lane's finish notice and on
  a usage read, the global record's `until` from a reset time, `orch status` and `orch next` lines, the credit
  runner's wait, the key `features.orchestrator.resetResume` (REQ-2075) · `cost-window --pr <n>`, the run-cost
  library (`scripts/lib/run-cost.cjs`), the `Cost` column of `ledger-row board` (REQ-2079) · `elapsedMs` in the three
  check results and in `handback.json`, the `TIME:` line, the per-run sum in `cost-window --pr` (REQ-2083) ·
  FEATURES, GUIDE, the orchestrator skill, the template, the CHANGELOG, D221 to D223, EXPERIMENTS §28.
- Out: any change to a default (every new key defaults off, plan D216) · writing the pull request number into a run
  log (the orchestrator skill already appends `run.end`; the number rides on it or on a `pr` event) · a batch
  measurement of REQ-2083 (the next batch's report reads the figure) · a version bump or tag (phase 3, L4).

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/`; `.mjs` entry points.
- With `resetResume` off, nothing of REQ-2075 runs: the back-off, the record and the account holds read as before.
- An account held by a reset time is never placed before that time; a reset time in the past or unreadable never
  holds anything (the back-off stands).
- A cost that a reader cannot price is `unmeasurable` with a reason, never `$0.00`, and a partial figure is marked
  partial (the rule of `cost-window`).
- `bite-check`, `test-edit-check`, `track-check` and `handback-check` stay free checks with unchanged exit codes.
- No bed name, project name or account name ships in kit text (`genericity`).

## Actors

| Actor | Source |
|---|---|
| the reset reader | scripts/lib/reset-resume.cjs |
| the 429 record | scripts/lib/orch-ratelimit.cjs |
| the orchestrator state | scripts/lib/orch-state.cjs, scripts/orch.mjs |
| the credit runner | scripts/lib/orch-credit.cjs |
| the run-cost reader | scripts/lib/run-cost.cjs, scripts/cost-window.mjs, scripts/ledger-row.mjs |
| the hand-back check | scripts/lib/handback-check.cjs, scripts/lib/bite-check.cjs, scripts/lib/test-edit-check.cjs |
| the profile loader | scripts/lib/profile.cjs |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2075 | With `features.orchestrator.resetResume` true (default false), the orchestrator reads a reset time from a seat's output: a JSON object or JSON line with `resets_at` / `resetsAt` / `reset_at` (epoch seconds or ISO) at the top, under `usage_limit`, under `error` or in a `rate_limits` list (the window with the highest `used_percent` wins), or a usage line that names a limit and a time ("usage limit reached, resets at 15:00 UTC", "resets in 2 hours"). On a lane's finish notice the whole result file is read; on `orch usage-read` the usage lines are. A future time holds the account: the readiness record gets `error: { kind: "LIMIT", until: <time>, reason: "resets_at" }`, placement skips it (`SKIP <account>: LIMIT until <time>`), `orch status` prints `held until <time> (resets_at)` on the account line and `orch next` prints `RESET-HOLD <account> until <time>`. The global 429 record takes the reset time as its `until` when one is read (`record429({ resetsAt })`), and the credit runner waits until it; a missing, past or unparsable time falls back to the current back-off. No seat starts on a held account before the time. With the key off nothing is read. | the reset reader, the 429 record, the orchestrator state, the credit runner, the profile loader | behaviour | plan item 1; a retry one minute after a five-hour limit hits the same wall |
| REQ-2079 | `cost-window --pr <n>` prints one line: `PR #<n> · <k> run(s) (<keys>) · $<total>` plus `· checks <s> s` when any run carries `elapsedMs`. A run belongs to the pull request when its run log holds an event with `pr: <n>` (a number, `"#<n>"` or `"PR <n>"`) on `run.start`, `run.end` or a `pr` event; its window is `run.start` to `run.end` (else the last event). The figure comes from the configured reader (`claude-code` or `codex`) over that window; a run whose reader cannot price every dispatch, a reader that is neither, `costAccounting` off, no run log for the number, or a run without a window makes the line `unmeasurable: <reason>` (the priced part named when there is one). `--json` adds one object per run. `--transcripts <dir>` points both readers at a directory. `ledger-row board <key> <ROW>` appends a `Cost` column to the header and the row while `features.costAccounting` is on: the run `<key>`'s priced total, or `unmeasurable (<reason>)`; with the feature off the column is absent. | the run-cost reader | behaviour | plan item 5; cost is read per window and per seat, never per pull request |
| REQ-2083 | `bite-check`, `test-edit-check` and `track-check` results carry `elapsedMs` (a whole number of milliseconds, measured around the check). `handback-check` carries `elapsedMs: { bite, testEdits, track, total }` in its result and writes it into `handback.json`; the printed block gets one line `TIME: checks <total> s (bite <s>, test-edit <s>, track <s>)` before the `HANDBACK:` line; `--json` carries the object. `cost-window --pr` reads `elapsedMs.total` from every run's `handback.json` and prints the sum as `checks <s> s`; `--json` gives it per run. Exit codes do not change. | the hand-back check, the run-cost reader | behaviour | plan item 9; the seconds the checks add are unmeasured |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2075a | REQ-2075 | assert | texts: `{"usage_limit":{"resets_at":1767000000}}`, `{"error":{"resets_at":"2026-12-28T15:00:00Z"}}`, a `rate_limits` list with two windows (`used_percent` 100 and 40), a stream line `{"type":"result","is_error":true,"result":"usage limit reached, resets at 15:00 UTC"}`, `RESULT: FAIL rate limit — resets in 2 hours`; and the non-texts `RESULT: PASS ok`, a `resets_at` in the past, `{"resets_at":"soon"}` | `resetTimeOf(text, { now })` | the ISO time (the 100 % window's) for each text; `null` for each non-text |
| AC-2075b | REQ-2075 | assert | a run with one lane on account `alpha`, a result file `RESULT: FAIL usage limit\n{"usage_limit":{"resets_at":<now + 2 h>}}`, the key on | `notice(root, run, lane, 'finish', { resetResume: true })` | the readiness record holds `alpha` with `LIMIT until <time>` and reason `resets_at`; `placement` skips it with `alpha: LIMIT until <time>`; `nextActions` carries `RESET-HOLD alpha until <time>`; at `<time> + 1 s` the account is placeable |
| AC-2075c | REQ-2075 | assert | the same result file, the key off (no option) | `notice(root, run, lane, 'finish')` | no error on the record; the lane is `DONE` as before |
| AC-2075d | REQ-2075 | assert | a 429 record at attempt 1 | `on429(null, { resetsAt: <now + 3 h> })` and `on429(null, { resetsAt: <now - 1 h> })` and `on429(null, { resetsAt: 'soon' })` | `until` is the reset time in the first; the back-off (30 to 60 s from now) in the other two |
| AC-2075e | REQ-2075 | assert | a replayed fixture of 20 limit events (tests/fixtures/reset-resume/limits.jsonl), each with a reset time and a seat that retries on a clock | the replay runs with the key on | 0 retries before a reset time; no account held past its reset time plus 60 s (the plan's keep rule) |
| AC-2075f | REQ-2075 | assert | `features.orchestrator.resetResume: "yes"` | `profile.load` | one error naming `features.orchestrator.resetResume: true or false`; FEATURES.md, GUIDE.md, the template and the orchestrator skill name the key |
| AC-2079a | REQ-2079 | assert | a project with `costAccounting` on (`claude-code`), two run logs: `k1` (`run.start` 09:00, `run.end` 11:00 with `pr: 12`) and `k2` (`run.start` 12:00 … `pr: "#12"`), a third `k3` with `pr: 13`; transcripts whose dispatches fall in those windows | `cost-window --pr 12 --transcripts <dir>` | one line `PR #12 · 2 runs (k1, k2) · $<sum>`; `--json` has two run objects with `key`, `since`, `until`, `cost`; `--pr 13` prices `k3` alone; `--pr 99` is `unmeasurable: no run log carries pr 99` |
| AC-2079b | REQ-2079 | assert | a run of PR 14 whose window holds a dispatch on an unpriced model | `cost-window --pr 14` | `PR #14 · 1 run (k4) · unmeasurable: k4 has 1 unpriced dispatch (priced part $<x>)`, never `$0.00` and never the priced part alone |
| AC-2079c | REQ-2079 | assert | the ledger fixture with `costAccounting` on and a run log `stock-levels` with a window, transcripts given | `ledger-row board stock-levels FIX-2 --transcripts <dir>` | the header ends `\| Cost \|` and the row ends `\| $<x> \|`; without a run log the cell is `unmeasurable (no run log for stock-levels)`; with `costAccounting` off the column is absent |
| AC-2083a | REQ-2083 | assert | the hand-back fixture repository (a biting test) | `handback-check --since <base> --brief brief.md --command <cmd> --run k --json` | the JSON and `handback.json` carry `elapsedMs` with whole-number `bite`, `testEdits`, `track`, `total` ≥ each part; the printed block has `TIME: checks <s> s (...)` before `HANDBACK:`; `bite-check --json` carries `elapsedMs` |
| AC-2083b | REQ-2083 | assert | the AC-2079a project with `handback.json` in `k1` (`elapsedMs.total` 4200) and `k2` (1800) | `cost-window --pr 12` | the line ends `· checks 6.0 s`; `--json` has `checksMs` per run and `checksMs: 6000` on the total |

## Expected effect and measurement

| Change | Expected | Pass line |
|---|---|---|
| REQ-2075 | a seat on a limited account retries at the reset, not before | the replay of 20 limit events: 0 retries before the reset time, no account held past the reset time plus 60 s (AC-2075e); a recorded hold on a machine with the key on before the default changes |
| REQ-2079 | a maintainer reads the cost of a pull request in one command | no measurement (plan) |
| REQ-2083 | the next batch's report reads the median seconds the checks add per run and their share of the run time | figure only, no bar; above 25 percent the EXPERIMENTS row says so and a decision follows (plan) |
