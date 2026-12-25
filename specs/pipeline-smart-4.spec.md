# Spec — pipeline-smart-4: the seat stays in the foreground, the brief is the task, the hand-back is one command and a walk

Module: pipeline-smart-4
Status: drafted under the autonomy mandate of 16 November 2026; George chose "fix it, keep the flag off, no run" and
"improve smart mode, take it as far as it goes" on 25 December 2026, reviewed the plan and said "go"

> The ninth round of cost work, read from the 100 E-smart cells of sixth-01 and seventh-01 (Library
> `benchmark/sixth-01/`, `benchmark/seventh-01/`; kit decisions D200 to D203). It extends
> `specs/pipeline-smart.spec.md` (REQ-2051 to REQ-2055), `specs/pipeline-smart-2.spec.md` (REQ-2056 to REQ-2061),
> `specs/pipeline-smart-3.spec.md` (REQ-2062 to REQ-2064) and amends `specs/pipeline-cost-4.spec.md` (REQ-2033,
> REQ-2034) and `specs/pipeline-smart-2.spec.md` (REQ-2060). Maintainer-only; it does not ship.

## Intent

The pooled reading of sixth-01 and seventh-01 (D202) put `--smart` at 93 of 100 against the pre-registered 96, with
every cost rule met (0.86 of E, 1.21 of B). George set the removal clause aside (D203): the flag stays
experimental-off and the faults behind the seven misses are fixed first. The cells say what the faults are:

1. **The seat ran in the background because the dispatch left the flag unset.** 96 of 113 smart dispatches passed
   `run_in_background: false` and none of them ran in the background. The 17 that left the flag out all did, at
   launch. The headless session then ended its turn with "the builder is running in the background, waiting", and
   Claude Code stopped the seat 600 seconds later (the idle wait after the final turn,
   `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS`). Six cells ended that way; three are misses (sixth T37-s3, T42-s1;
   seventh T43-s2). The rule "every seat runs in the foreground" is in the router and both playbooks; the flag was
   still left out 17 times. A rule a hook enforces is not forgotten.
2. **The hand-back read the checkers and nothing else.** In seventh T37-s5 bite-check printed `WEAK: 7` and
   test-edit-check printed eight `UNNAMED-TEST:` lines; the next message was `MERGE-READY`. Seven of the eight WEAK
   files were existing tests adapted to the change, which pass at the base by construction. No miss had one sentence
   of the brief probed against the application. On T37 all four misses fail `viewer refused on GET /metrics`: every
   builder excluded `/metrics` by hand from its own sweep test, and a strict guard turned an unknown URL into 403
   instead of 404. The four solved smart cells and 5 of 5 E cells decided the not-found state first.
3. **The brief was not the task.** 32 of 100 briefs were a summary of 160 to 3,300 characters; the dispatch pointed
   at that summary in 41 of 99 first dispatches and carried a shell placeholder (`$(cat …/brief.md)`) literally in 7.
   The builder opened `brief.md` in 49 of 100 cells. Two misses lost a literal the brief quoted: `entityId` became
   `<index>.entityId` (sixth T37-s2, seventh T37-s5).

The readings behind each row:

| Reading | Value | Source |
|---|---|---|
| Dispatches with `run_in_background: false` that ran in the background | 0 of 96 (smart), 0 of 52 (E) | results transcripts, `tool_use` inputs against `task_started.is_backgrounded` |
| Dispatches without the flag that ran in the background | 17 of 17 (smart), 26 of 26 (E) | the same |
| Seats stopped 600 s after the last turn | 6 of 100 cells; 3 misses | `task_notification status: stopped` against the run's `result` time |
| Briefs under 95 percent of the task | 32 summary, 4 near-verbatim, 64 verbatim | brief.md against `tasks/<T>/prompt.md` |
| Builder read `brief.md` | 49 of 100 | the seat's Read and cat calls |
| bite-check skipped after a return | 25 of 100 cells | orchestrator Bash calls |
| Weak assertions per run | smart 0.68, B 1.44, E 1.74 | grader |
| Cost per run and its split | 0.90 USD; builder about 0.70 (28 messages over a 63K context) | record.json tokens at the recorded prices |

## Scope

- In: the guard sets the flag and the session waits (AM-26, AM-27) · the report gate reads seats and the hand-back
  file (AM-28) · the task file (REQ-2065) · the brief is the task file and the dispatch names it (REQ-2066) ·
  `handback-check` (REQ-2067) · the walk (REQ-2068) · the literal and route-order rules (REQ-2069) · the caps
  (AM-29) · D203 and the EXPERIMENTS §31 row.
- Out: the in-session FIX build (D204: cost-neutral on the data and weak assertions four times higher) · the default
  install's prefix rewrites and a builder context budget (named in the plan for a later spec) · a benchmark run
  (none; George) · the explorers removal (D195, its own PR).

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/`; the hooks under `hooks/claude-code/` load project
  code through `hook-trust.cjs` only.
- Every hook has a feature key and is copied, never armed (AGENTS.md rule 11). `taskCapture` is new and
  experimental-off; `foregroundGuard`, `reportGate` and `handbackGate` stay experimental-off.
- `size-task`, `bite-check`, `test-edit-check`, `track-check` and `handback-check` are free checks: no §16 feature, no
  off state. `handback-check` writes two files into the run folder and nothing else.
- The size is a floor (REQ-2003); nothing de-escalates. The seat rule (REQ-2061) is unchanged: FIX, ADDITIVE and FULL
  dispatch the builder.
- The router stays under 90 lines and 7 KB (AM-29); the FIX and ADDITIVE playbooks under 10 KB; the full skill under
  420 lines; the default install under the AC-2037d cap this spec measures.
- No bed name ships in kit text: no `/metrics`, `entityId`, `T37` or `ledger` in a shipped file (`genericity`).

## Actors

| Actor | Source |
|---|---|
| the orchestrator | skills/smart/build-module-pipeline.md, skills/build-module-pipeline.md, skills/references/track-*.md |
| the guard and the gate | hooks/claude-code/foreground-guard.cjs, hooks/claude-code/report-gate.cjs |
| the task capture | hooks/claude-code/task-capture.cjs |
| the sizer | scripts/lib/size-task.cjs |
| the hand-back check | scripts/handback-check.mjs, scripts/lib/handback-check.cjs |
| the builder seat | agents/module-builder.md |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2065 | A `UserPromptSubmit` hook, `hooks/claude-code/task-capture.cjs`, under `features.taskCapture` (experimental-off, EXPERIMENTS §31). With the key on it writes the first prompt of a session byte for byte to `<paths.logs>/tasks/<session_id>.md`, and copies it to `<paths.runs>/task.md` when no run is open (the foreground guard's `openRuns` reading) and the session's file did not exist yet. A later prompt in the same session changes neither file. The hook prints nothing, exits 0, and passes on the key off, no trusted profile or a failure. `unpack` copies it with the other hooks and the settings block carries its entry. | the task capture | hook | finding 3 |
| REQ-2066 | The router's step 1 and the full skill's Phase 0.5: when `<paths.runs>/task.md` exists, brief.md is `Human:` and `Size hint:` followed by the task file verbatim; otherwise the heredoc as before (REQ-2062). `size-task --task <file>` reads a file the same way as `--brief`. The fixed dispatch header gains `BRIEF-PATH` after `BOARD-PATH`; every seat prompt names the brief's path and carries the task text or the path, never a summary of the orchestrator's own and never a shell placeholder (`$(`). The builder persona opens `BRIEF-PATH` before the board. | the orchestrator, the sizer, the builder | rule, CLI, text | finding 3 |
| REQ-2067 | `run handback-check --since <base> --brief <file> [--run <key>] [--track <TRACK>] [--command "<cmd> {files}"] [--medium] [--solo] [--shared a,b] [--json]`: bite-check, test-edit-check and track-check in one process through their `check()` functions, never spawned, each printing its own block. A `WEAK:` file that existed at the base is printed as `ADAPTED: <file> (existed at <base>; test-edit-check reads it)` and does not refuse; weak cases refuse as before. A `LITERAL-MISSING: <x>` line names each backtick literal of a finding block (one token, no `/`, no space, at least three characters) absent from the diff since the base; it refuses only when the brief carries a finding list. The last line is `HANDBACK: clean` or `HANDBACK: refused (<reasons>)`. Exit 0 clean; 1 refused (a weak case or file not adapted, a refused test edit, a missing literal, or `ESCALATE` from track-check on SOLO, SMALL or MEDIUM); 2 bad argument, unknown base or not a repository; 3 not configured (no test command: `handback-check: bite-check not configured`, never clean). With `--run <key>` it writes `<paths.runs>/<key>/handback.json` (the three results, the literals, the verdict) and `walk.md` (REQ-2068). The playbooks and the full skill call it once in place of the three commands; `tool-groups` lists it under `pipeline`. | the hand-back check | CLI, reading | finding 2 |
| REQ-2068 | `size-task` gains `expectedSentences(text)`: for each finding block of a brief, the sentences that carry a verified phrase (`VERIFIED_PHRASES`) or a sweep word (`every`, `all`, `any`, `no`, `none`, `never`, `nothing`), each as `{ finding, text, sweep }`; the JSON reading lists them as `sentences`. `handback-check --run <key>` writes them to `<paths.runs>/<key>/walk.md` as a numbered list, a sweep marked `(sweep: enumerate the set from its source)`, and adds one control item on FIX and ADDITIVE: `one request to a URL the application does not route, with the lowest-privilege credential: the status equals the base's`. It prints `WALK: <n> items (<path>)`. The FIX and ADDITIVE playbooks: after the hand-back command the orchestrator does one request or one focused test run per item, at most one per finding, and the report carries a `Walk:` block with one line per item, `WALK n: <command> → <observed> → pass` or `fail`; a sweep's set is enumerated from the machine-readable source (the API document's operations, a schema, a route table) with no hand-written exclusion; a batch rule gets one atomicity test. | the sizer, the hand-back check, the orchestrator | reading, CLI, rule | finding 2 |
| REQ-2069 | The builder persona and the FIX and ADDITIVE playbooks: every identifier, path, status or message the brief quotes is used literally, never improved; a guard added to a route layer keeps the existing not-found and public-route decisions ahead of it; a convention or budget document the brief names is read before the change. | the builder, the orchestrator | text | finding 2 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2065a | REQ-2065 | assert | `features.taskCapture` on, a prompt `P`, session `s1`, no run open | `decide` / the hook as a process | `<paths.logs>/tasks/s1.md` equals `P`; `<paths.runs>/task.md` equals `P`; stdout empty, exit 0 |
| AC-2065b | REQ-2065 | assert | the same session's second prompt `Q`; a new session `s2` with a run open | the same | both files still read `P`; `tasks/s2.md` is written and `task.md` is not changed |
| AC-2065c | REQ-2065 | assert | the key off; an untrusted profile | the same | nothing written, exit 0 |
| AC-2065d | REQ-2065 | assert | `unpack` for Claude Code; `adapters/claude-code.md`; `FEATURES.md`; `hooks/README.md`; `profile.cjs` | read | the hook is copied; the settings block has a `UserPromptSubmit` entry running it and `env` carries `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: "3600000"`; a `taskCapture` row; `FEATURES.taskCapture` experimental-off with `experiment: '§31'` |
| AC-2066a | REQ-2066 | assert | the router and the full skill | read | `task.md`, `BRIEF-PATH`, `verbatim`, `heredoc`, `never a summary`, `$(`, `Async agent launched`, `run_in_background: false`, `handback-check` |
| AC-2066b | REQ-2066 | assert | a brief file | `size-task --task <file>` | the same `SIZE:` line as `--brief <file>` |
| AC-2066c | REQ-2066 | assert | the builder persona and the four playbooks | read | the persona reads `BRIEF-PATH` before the board; each playbook's dispatch header carries `BRIEF-PATH`; no playbook prints a `$(cat` placeholder in a dispatch |
| AC-2067a | REQ-2067 | assert | the test repository with an added biting test, a base-existing test adapted so that it passes at the base, and a diff | `handback-check --since <base> --brief <file>` | the bite-check block, the `ADAPTED:` line for the adapted file, the test-edit block, the track block, `HANDBACK: clean`, exit 0 |
| AC-2067b | REQ-2067 | assert | an added test with a case that passes at the base; a deleted test; a brief with a finding block quoting `` `fooBar` `` absent from the diff | the same | `HANDBACK: refused (weak case; test edit; literal fooBar)`, exit 1; without a finding list the literal is recorded and does not refuse |
| AC-2067c | REQ-2067 | assert | no test command derivable; a bad `--since`; outside a repository | the same | `handback-check: bite-check not configured`, exit 3; exit 2; exit 2 |
| AC-2067d | REQ-2067 | assert | `--run k` on a repository with `.pipeline/k/` | the same | `.pipeline/k/handback.json` with `verdict`, `bite`, `testEdits`, `track`, `literals`; `tool-groups` lists `handback-check` in both tables; `docs-check` accepts the run hint |
| AC-2068a | REQ-2068 | assert | a brief with four finding blocks, the second saying "every documented write is refused", the fourth with no verified phrase | `expectedSentences` | three items, the second `sweep: true`, each with its `finding` number |
| AC-2068b | REQ-2068 | assert | `--run k --track FIX --brief <that brief>` | `handback-check` | `walk.md` with items 1 to 3, item 2 marked a sweep, item 4 the control; `WALK: 4 items`; `size-task --json` lists `sentences` |
| AC-2068c | REQ-2068 | assert | `track-fix.md`, `track-additive.md` | read | `WALK n:`, `Walk:`, `one per finding`, `no hand-written exclusion`, `atomicity`, `machine-readable`; each under 10 KB |
| AC-2069a | REQ-2069 | assert | the builder persona, `track-fix.md`, `track-additive.md` | read | `literally`, `never improved`, `not-found`, `before the change`; no bed name (`genericity`) |
| AC-AM26a | AM-26 | assert | `features.foregroundGuard` on; a `Task` input without `run_in_background`; with `false`; with `true`; the key off | `decide` | `{ update: { …tool_input, run_in_background: false } }`; `{ block: false }` with no update (an explicit false needs no rewrite); `{ block: true }` as today; `{ block: false }` with no update |
| AC-AM26b | AM-26 | assert | the hook as a process with the update case | run | stdout is `{"hookSpecificOutput":{"hookEventName":"PreToolUse","updatedInput":{…}}}`, exit 0; the deny case stays exit 2 |
| AC-AM28a | AM-28 | assert | `features.reportGate` on, `stop_hook_active: true`, `background_tasks: [{ type: 'subagent', status: 'running' }]` | `decide` | block, the reason names the seat and REQ-2034; with `status: 'completed'` the header reading as before |
| AC-AM28b | AM-28 | assert | an open run with `handback.json` whose verdict is `refused`; the last message carries the header and `HANDBACK: refused` with no `Needs a human` line; then with one; then `HANDBACK: clean` over the refused file; then over a file rewritten clean | `decide` | block naming the missing row; pass; block (the file reads `refused`); pass |
| AC-AM28c | AM-28 | assert | an open run with `walk.md` of 3 items; a message with `WALK 1:` and `WALK 2:` only; then all three | `decide` | block naming item 3; pass |
| AC-AM29a | AM-29 | assert | the router, the full skill, the FIX and ADDITIVE playbooks, the default install | measure | router under 90 lines and 7,168 bytes; skill under 420 lines; each playbook under 10,240 bytes; the install under the measured cap in this spec |

## Expected effect and measurement

No run is scheduled (George, 25 December 2026). The rows below are the pass line for the next measurement, when one
is chosen; the plan names T37, T42 and T43 as the decisive cells, not a SMALL bed (the smart SMALL track is 11 of 11
and E 50 of 50 there).

| Change | Expected | Pass line |
|---|---|---|
| AM-26, AM-27 | no dispatch runs in the background; no seat stopped at the wait ceiling | `task_started.is_backgrounded` false in every dispatch; `Track:` in 50 of 50 |
| REQ-2065, REQ-2066 | the builder reads the whole task | the brief equals the task in every cell; the builder opens it in every cell |
| REQ-2067, AM-28 | a refusal is read | `HANDBACK:` in every report; no `MERGE-READY` beside a refusal without a `Needs a human` row |
| REQ-2068, REQ-2069 | the T37-shaped miss | T37 at least 9 of 10; weak assertions at most 1.0 per run |
| all | cost | at most 0.95 USD per run (E 1.05); the plan estimates 0.94 |

## API contract

No API contract: two hook changes, one hook, one command, one reading, text.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-26 | pipeline-cost-4 REQ-2033, "a dispatch with `run_in_background` true is denied" | holds; with the key on, a `Task` or `Agent` input without the flag, or with `false`, is answered with `updatedInput` that sets `run_in_background: false` (PreToolUse `hookSpecificOutput`), so the flag is never left to the host's default | D205 |
| AM-27 | pipeline-cost-4 REQ-2034, "a run never ends its turn while a seat runs" | holds; the settings block's `env` sets `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS` to `3600000` (`0` stops a background task five seconds after the result, measured on 2.1.356), and the router and skill say that an `Async agent launched` return is not a return and that a `stopped` seat leaves the tree unfinished | D205 |
| AM-28 | pipeline-smart-2 REQ-2060, "`stop_hook_active` true passes" | the header and hand-back readings still pass on the second stop; a running `subagent` in `background_tasks` blocks on every stop; `handback.json` and `walk.md` in the open run add the `HANDBACK:` and `Walk:` readings | D206 |
| AM-29 | pipeline-smart AC-2051d and pipeline-smart-2 AC-2058a, AC-2061a, pipeline-cost-4 AC-2037d: the router under 80 lines and 6 KB, the FIX playbook under 8 KB, the skill under 400 lines, the install under 575,000 bytes | the router under 90 lines and 7,168 bytes; the FIX and ADDITIVE playbooks under 10,240 bytes; the skill under 420 lines; the install cap set from the measurement on this branch with two percent headroom | D207 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why set the flag in a hook when the playbooks already say "foreground"? | AM-26 | 17 of 113 dispatches left it out with the sentence in front of the orchestrator; every one of them ran in the background. A rule a hook enforces is not forgotten (D152, D156). Answered 25 December 2026. |
| Q-2 | Why not build FIX in-session as the default install did on T37? | out of scope | On the 48 FIX cells its trigger would catch, smart cost 0.97 USD with weak 0.56 and E in-session 0.96 with weak 2.25; E solved 50 of 50 with and without a builder, so its T37 solve cannot be credited to the shape. D204. Answered 25 December 2026. |
| Q-3 | Why a control item in the walk? | REQ-2068 | The four T37 misses excluded the same route by hand; a fixed request to an unroutable URL is task-agnostic and shows the not-found ordering in one line. Answered 25 December 2026. |
| Q-4 | Why does the task file live under `paths.logs`? | REQ-2065 | A folder under `paths.runs` is a run to `openRuns`, and a file written there opens both guards for 12 hours in every session. Answered 25 December 2026. |

## Decision log

Kit decision ids continue the kit's own sequence (D202 was the last, `specs/pipeline-smart-3.spec.md` and
EXPERIMENTS §31). The rows are also appended to `DECISIONS.md`.

| Id | Decision | Why |
|---|---|---|
| D203 | George set D201's removal clause aside on 25 December 2026: `--smart` stays shipped experimental-off, PR 59 is closed, and the faults behind the seven pooled misses are fixed before any next measurement. The §31 row keeps `drop` for the candidate-default question. | The pooled rule was missed by three cells; the seven misses trace to a seat left to the host's background default, a hand-back that read no sentence of the brief, and a brief that was not the task, none of which is the sizing idea. |
| D204 | The in-session FIX build is not done. | On the 48 FIX cells its trigger would catch, smart cost 0.97 USD with weak 0.56 against E in-session 0.96 with weak 2.25; E solved 50 of 50 with and without a builder. |
| D205 | The foreground guard answers every dispatch with `run_in_background: false` and the settings block raises the headless wait ceiling to one hour (3,600,000 ms; `0` means no drain wait, measured). | 0 of 148 dispatches with the flag ran in the background; 43 of 43 without it did; six seats were stopped 600 seconds after the last turn. |
| D206 | The report gate blocks while a seat runs, on every stop, and requires `HANDBACK:` and `WALK n:` when the run folder holds `handback.json` and `walk.md`. | Seventh T37-s5 wrote `MERGE-READY` over `WEAK: 7`; no miss had a sentence of the brief probed. |
| D207 | The router grows to 90 lines and 7 KB, the FIX and ADDITIVE playbooks to 10 KB, the skill to 420 lines. | The router was at 6,143 of 6,144 bytes; `BRIEF-PATH`, the seat sentences and the walk do not fit. |
