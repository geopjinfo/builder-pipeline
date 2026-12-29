# Spec — event-channel: one append-only event log for the orchestrator store

Module: event-channel
Status: drafted under the autonomy mandate of 16 November 2026; George asked for a common channel for threads, agents
and the coordinator on 29 December 2026 ("secured IPC channel ... locks, progresses and changes", 19:58Z) and chose
"Go: PR 0 now, then PR 1 and 2" at 21:57Z

> PR 1 of the shared event channel plan (https://claude.ai/artifact/2B7vfLH26itEZLcwVXyRif). It follows
> `specs/lock-liveness.spec.md` (PR 0, REQ-2090, REQ-2093) and amends it (AM-38). PR 2 adds the seat events written by
> the hooks and the seat-log deny (REQ-2092, AM-40), the reporter's lock alert (REQ-2095) and `orch why` (REQ-2099).
> Maintainer-only; it does not ship.

## Intent

The orchestrator store keeps its state in files: the run state, the claims and lease records, nine lock files, and
`runs/<run>/events.jsonl`, an append-only log of the run's transitions written as `{at, type}` since 1.0. The lock
and claim moments of the store (a wait, a takeover, a refused claim) are written nowhere, so a stalled run is read by
opening the files by hand over ssh. The plan weighed a Node daemon and a Rust broker against a file log and chose the
log (D235): the kit is zero-dependency on Node 18, the peer survey's avoid list names a listening local server, and the
rate is tens of events a minute.

This spec adds one envelope, one append, one reader and one store-wide day file. The run's own log keeps its file
and its old lines; the reader maps both shapes. Nothing is signed: every writer runs as one user on one machine, so a
key that user owns proves nothing (D241). The key `features.eventBus` is `experimental-off`; off means the module is
never loaded and no file is written. The default is decided on EXPERIMENTS §32 after one real batch (D242).

## Scope

- In: `scripts/lib/event-bus.cjs` (REQ-2089) · lock events from `withLock` (AM-38) · claim events and `claims: stale`
  lines in `orch status` (REQ-2091) · the day files and `run-sweep` items (REQ-2094) · `orch events` (the reader for a
  person, REQ-2093 amended) · the concurrency rules (REQ-2096) · the key, FEATURES, GUIDE, EXPERIMENTS §32, D235 to
  D242, CHANGELOG (REQ-2097) · `tests/event-bus.test.mjs` · PR 2: `seat.dispatch` and `seat.return` from the two
  Claude Code hooks, the seat-log deny in `hooks/protected-paths.cjs` (REQ-2092, AM-40) · the reporter's `lock` alert
  (REQ-2095) · `orch why <run> <lane>` (REQ-2099) · `tests/event-bus-seats.test.mjs`.
- Out: a daemon, a socket, a named pipe or a binary (D235) · a signature or a hash chain (D241) · a change to
  `.pipeline/<key>/run.jsonl` or to `run-log.cjs` (D238) · a `claim.stale` alert (a stale claim is a reading of
  `orch status`, not an event; Q-4) · seat events from Codex or Antigravity (no hook there sees a dispatch) · a change
  to `orch status --json` (its shape is an array of runs) · a `machine.resume` line (a sleeping
  machine cannot be told from a long merge in one process; dropped) · cross-machine transport (the coordinator reads
  `orch status --json` and `orch events --json` over ssh).

### INVARIANTS

- Zero dependencies and Node 18. `append` is one `fs.writeSync` on a descriptor opened with `a`; it never throws,
  never retries a short write, never takes a lock and never renames.
- An evidence file is never rewritten. A day file is never trimmed; `run-sweep` moves it whole by rename (D86).
- Inside a file the byte offset is the order. Across files `ts` merges them and file order breaks a tie. No sequence
  number.
- Code writes events; a model never does. No event carries a secret, a brief's text, model output or a transcript:
  `data` holds ids, paths, counts, pids and verdicts.
- With the key off, `event-bus.cjs` is not in `require.cache` after any store write, and no `events/` folder exists.
- The reader never drops a parseable line. A torn or glued line is counted `corrupt`; a line with no kind or time
  is counted `unrecognised`.

## Actors

| Actor | Source |
|---|---|
| the bus | scripts/lib/event-bus.cjs |
| the store | scripts/lib/orch-store.cjs (`withLock`, `emitEvent`) |
| claims and the lease | scripts/lib/orch-claims.cjs, scripts/lib/orch-lease.cjs |
| the command | scripts/orch.mjs (`events`, `status`, `wait`) |
| the sweep | scripts/lib/run-sweep.cjs |
| the profile registry | scripts/lib/profile.cjs, PIPELINE_PROFILE.template.md |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2089 | `event-bus.cjs` exports `append(file, kind, data, { by, ctx })`, `emit(kind, data, opts)`, `read(files, { cursor, kinds, since, max })`, `newLines`, `waitForLines`, `dayFile`, `dayFiles` and `configure`. `append` writes one line `{ v: 1, ts, kind, by: { proc, pid }, run?, lane?, cmd?, id, data }`, LF only, with one `fs.writeSync` on a descriptor opened with `a` and mode 0600; it checks the bytes written, counts a failed or short write as dropped, prints one stderr line per process, returns false and never throws; the next append that lands is preceded by a `bus.dropped` line with the count. A line over 64 KB has its `data` cut to its first keys and `truncated: true`. `read` keeps file order inside a file, merges files by `ts` with file order as the tie-break, maps `at` and `type` of a 1.0 line to `ts` and `kind` (as `v: 0`), recovers a glued line by parsing from the first `{"v":` after a failure, caps a read line at 64 KiB, counts `corrupt` and `unrecognised`, and returns one byte offset per file as `cursor`; a file shorter than its offset is read again from 0. `newLines` and `waitForLines` are the byte-offset reader `orch wait` used in `orch-lease.cjs`, which now loads them from the bus on the first wait. | the bus | behaviour | George, 29 Dec 2026 19:58Z; D235, D236 |
| REQ-2091 | With the key on, `claim` writes `claim.acquire` (`owned`, `hot` counts) or `claim.refused` (the conflicts) and `release` writes `claim.release` (the count, only when something was released), each with the run and lane. `orch status` prints one `claims: stale <run>/<lane> <pattern> — <why>; orch release-stale --apply once the new lane owns the work` line per claim that nothing live holds (a paused run, a MERGED or FAILED lane, a lane or run that is gone), with or without the key; a LAUNCHED lane's claim prints nothing. Lease events keep their names and their file. | claims, the command | behaviour | D237 |
| REQ-2094 | The store-wide log is `<orch root>/events/<YYYY-MM-DD>.jsonl`, one file per UTC day of the write, created by the first event of the day. Nothing trims or rewrites a day file. `run-sweep` lists day files as `event log` items beside run folders, judged by `keepDays`, and moves a SWEEP item to the trash by rename; the module holds no delete. A reader's cursor is one offset per file, so a rotation finishes the old file and starts the new one at 0 with no line lost or doubled. | the bus, the sweep | behaviour | D239 |
| REQ-2096 | Eight processes that each append 500 lines of 300 to 3,900 bytes to one file produce 4,000 whole lines with no interleaving and no CR, on ubuntu-latest and windows-latest. A short write (a mocked `writeSync` that writes half the buffer) is counted dropped and the half line is counted `corrupt` by the reader, never read as an event. | the bus | invariant | D236; the plan's review finding 5 |
| REQ-2097 | `features.eventBus` is registered as `{ state: 'experimental-off', lockEvents: 'faults' }` with `experiment: '§32'`, in the registry and the template. With the key on, `orch` sets the process flag the store reads and configures the bus with the store root, `lockEvents` and the command's context (`cmd`, the run when the first argument is one). With the key off nothing is loaded and nothing is written: a scripted `init`, `claim` and `set` sequence under `BUILDER_ORCH_DIR` writes the same file tree as 2.3.0 and the same `state.json` after one normaliser (ISO times, the fixture directory); with the key on it writes that tree plus the day file. FEATURES, GUIDE, EXPERIMENTS §32 (in the heading and decision-row shape `experiments.cjs` reads), DECISIONS D235 to D242 and CHANGELOG [Unreleased] land with the code. | the profile registry, the docs | ledger | project rule; D242 |
| REQ-2092 | With `features.eventBus` on and `seatEvents` not false, the foreground guard writes one `seat.dispatch` line (`seat`, `track`, `brief`, `tool`) to the run's own event log (`<paths.runs>/<key>/`, the events file) for the run an allowed `Task` or `Agent` dispatch names (its `PLAN-PATH` or `BRIEF-PATH`, else the newest open run), and the handback gate writes one `seat.return` line (`seat`, `verdict` pass or block, `missing`, `elapsedMs` since that seat's last `seat.dispatch` in the same file) to the newest open run on every stop of a seat with an `agent_type`. Each hook carries its own appender (one open-append-close, mode 0600) and loads no new kit script; a write failure changes no verdict. A denied dispatch, a timer call, the key off or `seatEvents: false` writes nothing. With the key on, `hooks/protected-paths.cjs` denies a seat (an input with `agent_type`) any `Write`, `Edit`, `MultiEdit`, `NotebookEdit`, `Bash` or `PowerShell` write to a `*.jsonl` under `paths.runs`, by spelling, with a reason that names this requirement; the orchestrating session, another file, and the key off are not touched. | the two hooks, protected-paths | behaviour | D238 |
| REQ-2095 | The reporter's closed alert set gains `lock`. `alertPoll` reads the store's two newest day files from the offset it keeps per file (`events/<day>.jsonl`), as it reads a run's own event log; a `lock.takeover` or `lock.busy` envelope is one alert line naming the kind, the lock, the pid, dead or alive, the run and the command, behind the outbound guard, sent once. A `lock.wait`, a `lock.release` and a claim event are not alerts. | report | behaviour | D240 |
| REQ-2098 | `orch events` refuses nothing and alters nothing: it reads the day files and, with `--run <run>`, the run's own log, merged by time; `--kind a,b`, `--since <iso>` and `--max <n>` (default 200, the newest) filter; `--json` prints `{ events, corrupt, unrecognised, cursor }` with relative file names. With no day file the one line says so. A corrupt line is counted, never printed as an event and never an error. | the command | refusal | D240 |
| REQ-2099 | `orch why <run> <lane> [--max <n>] [--json]` prints one lane's story in one call: its status and stall reason, seat and branch, its timings, its claims, the lock files of the store and of its run with holder and age, the last `max` (20) lines about the lane from the run's own event log and from the day files (those with the run and the lane, or the run and no lane). `--json` carries the same fields. An unknown run or lane exits 2 and names the lanes. Nothing is written. | the command | behaviour | D240 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2089a | REQ-2089 | assert | an empty folder | `append` three events, two with a context | three lines, each parses, `v` 1, ISO `ts`, `run`, `lane` and `cmd` from the context, `by.pid` the process, ids distinct and per process, no CR, no `sig`, no `seq`; a null `data` becomes `{}` |
| AC-2089b | REQ-2089 | assert | a 100 KB `data` | `append` | the line is at most 64 KB, `truncated` true, the first key kept, the blob gone |
| AC-2089c | REQ-2089 | assert | a file with a 1.0 line, a `{ts, kind}` line, a torn prefix glued to a good line, a `{kind}` line with no time, a non-JSON line and an older line last | `read` | four events in `ts` order with the 1.0 line as `v` 0 and its fields in `data`; `corrupt` 2; `unrecognised` 1; the cursor is the file size and a second read with it is empty; `kinds`, `since` and `max` filter |
| AC-2089d | REQ-2089 | assert | a path whose parent is a file | two appends there, then one to a good file | false, false, true; one stderr line; the good file holds `bus.dropped` with count 2 and then the event; the dropped count is back to 0 |
| AC-2089e | REQ-2089 | assert | two files with three equal-`ts` events across them | `read([a, b])` | the equal-`ts` events keep file order (a before b); `newLines` returns whole lines only and a half line waits |
| AC-2090e | AM-38 | assert | the channel on with `lockEvents` faults | a 10 ms hold, a 1.1 s hold, then `all` and a 10 ms hold | nothing; one `lock.release` with `heldMs`, `run` and `cmd`; then one `lock.acquire` with `waitedMs` |
| AC-2090f | AM-38 | assert | a child holds a lock 1.6 s; a second child waits; then a live holder outlasts a 1.3 s wait; then a dead holder | the waits run | `lock.wait` once (`heldBy`, `pidAlive` true, `waitedMs` over 1 s) then `lock.release`; then `lock.wait` and `lock.busy`; then `lock.takeover` with `fromPid`, `pidAlive` false and `ageMs` |
| AC-2091a | REQ-2091 | assert | the channel on | two disjoint claims, one overlapping, one release, one release of nothing | `claim.acquire` ×2, `claim.refused` with the conflict row, `claim.release` with count 1 and nothing for the empty release; the claims file holds the claims and only the claims |
| AC-2091b | REQ-2091 | assert | a run with a LAUNCHED lane, a MERGED lane and a claim of a missing run | `orch status` | one `claims: stale` line for the MERGED lane with `lane MERGED`, one for the missing run with `run not found`, none for the LAUNCHED lane |
| AC-2094a | REQ-2094 | assert | a day file of a past day | `emit` today | two day files in date order; `read` merges them; the old file is byte-identical |
| AC-2094b | REQ-2094 | assert | day files 1, 10 and 40 days old, `keepDays` 30 | `run-sweep` `scan` then `run --apply` | three `event log` items, the 40-day one SWEEP; it is in `logs/trash/<today>/`; the others stay; the store's claims file is not an item; the module source holds no `rmSync`, `rmdirSync` or `unlinkSync` |
| AC-2094c | REQ-2094 | assert | a cursor on day 1, then a line on day 1 and a new day 2 file, then day 2 rewritten shorter | three reads with the cursor | `b, c`; nothing; `d` from 0 |
| AC-2096a | REQ-2096 | assert | eight child processes, 500 appends each | after they exit | 4,000 lines, each parses with its own padding length, 500 per writer, no CR |
| AC-2096b | REQ-2096 | assert | a `writeSync` that writes half the buffer once | two appends, then `read` | false, true; `bus.dropped` then the event; `corrupt` 1 |
| AC-2097a | REQ-2097 | assert | the key off (no process flag) | `withLock`, `claim`, `release` and a `require` of the lease module in a child | `event-bus.cjs` is not in `require.cache`; no `events/` folder; `waitForEvents` is still a function |
| AC-2097b | REQ-2097 | assert | the same `init`, `claim`, `set` sequence with the key off and on | the trees are listed | equal but for `events/<today>.jsonl`; `state.json` equal after the normaliser; the day file holds one `claim.acquire` with `cmd` claim; `orch events` prints it and the summary line; `--run r1 --json` merges the run's 1.0 lines (`run.init` as `v` 0) and names both files in `cursor`; with no day file the summary says so |
| AC-2097c | REQ-2097 | assert | the kit's own checkout | the registry, the template, FEATURES, EXPERIMENTS, `experiments --check` | the key as registered; the template line; the FEATURES row names `features.eventBus`; the §32 heading carries `` `eventBus` (experimental-off, unmeasured)``; the check exits 0 |
| AC-2092a | REQ-2092 | assert | the key on, a run folder with a brief | a `Task` dispatch of `module-builder` with `TRACK: ADDITIVE` and `BRIEF-PATH` | the verdict is the 2.3.0 one (`updatedInput` with `run_in_background: false`); one `seat.dispatch` with `seat`, `track`, `brief`, `tool` and `run` the key in the folder's event log; a background dispatch (denied), a timer call, the key off and `seatEvents: false` add nothing |
| AC-2092b | REQ-2092 | assert | the key on, a `seat.dispatch` of the builder 90 s ago | a SubagentStop with no lines, then with the three lines, then from another seat | `block` with the 2.3.0 reason, then `pass`, then `pass`; three `seat.return` lines with `verdict`, `missing` 3, 0, 0 and `elapsedMs` 90,000, 95,000, null; the key off writes nothing |
| AC-2092c | REQ-2092 | assert | a fence with no prefixes and the seat-log rule on | `module-tester` writes a run log under the runs folder by `Write`, `Edit`, a `>>` and a `tee -a`; a backslash spelling | each is denied with REQ-2092 and the seat in the reason; `handback.json`, a `.jsonl` outside the runs folder, `cat` of the log, the orchestrating session and the rule off pass; the rule reads `paths.runs` and `features.eventBus.state` from the profile and is null when the key is off |
| AC-2095b | REQ-2095 | assert | `alertOn: ["lock"]`, a day file with one `lock.release` | the first poll; a `lock.wait` and a `lock.takeover` appended; the next two polls | the first poll sends nothing and records the offset; the second sends one `alert lock: lock.takeover <lock> pid <n> (dead) run <run> by <cmd> (<ts>)`; the third sends nothing; `lock.busy` is `lock`, `lock.wait` and `claim.refused` are null; `validateReporter` accepts `lock` |
| AC-2099a | REQ-2099 | assert | a run with two lanes, two claims, a STALLED lane and two day-file lines | `orch why r1 l1`, then `--json`, then an unknown lane | the status and stall reason line, `claims: f1.ts`, the lane's `lane.set` line, one store event, nothing of the other lane; the JSON carries `status`, `claims`, `storeEvents`; exit 2 |

## Expected effect and measurement

The channel is a ledger and a reader. It changes no seat and no solve rate, so it is not measured on the benchmark bed.
The bars are in EXPERIMENTS §32: the fault bed in `npm test` on both runners (AC-2090f, AC-2096a and b, and the
lock-liveness cases), `withLock` overhead, and one real batch with the key on. The keep rule decides a candidate
default; George decides the default (D242).

| Change | Expected | Pass line |
|---|---|---|
| REQ-2089, REQ-2096 | one append cannot interleave or throw | AC-2096a and b green on both runners |
| AM-38, REQ-2091 | a wait, a takeover and a refused claim are one line each | AC-2090f, AC-2091a |
| REQ-2097 | off means unchanged | AC-2097a and b |

## API contract

No API contract. One new file shape, the day file `<orch root>/events/<YYYY-MM-DD>.jsonl`, written by the bus only.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-38 | lock-liveness REQ-2090, `withLock` | with the key on, `withLock` writes `lock.wait` once a wait passes 1 s, `lock.busy` when it gives up, `lock.takeover` with `fromPid`, `pidAlive` and `ageMs`, `lock.release` when a hold passes 1 s, and `lock.acquire` only with `lockEvents: "all"`; the lines carry the command's context and go to the day file; the lock rule itself is unchanged | D237 |
| AM-39 | lock-liveness REQ-2093, `orch locks` | `orch events [--run] [--kind] [--since] [--max] [--json]` is the second reader; `orch status --json` stays an array of runs | D240 |
| AM-40 | protected-paths (the fence hook), `decide` | with `features.eventBus` on, a hook input that carries `agent_type` may not write a `*.jsonl` under `paths.runs` by any route the hook judges; the rule is read from the same §16 block as `protected` and is absent when the key is off; the fence's own rules are unchanged | D238 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why does the store read a process flag and not the profile? | REQ-2097 | `orch-store.cjs` is required by capacity, accounts and the credit lane with no settings in hand; one flag set by the command that loaded the profile keeps the store free of the registry and keeps the module unloaded when the key is off. Answered 29 December 2026. |
| Q-2 | Why no `machine.resume` line? | REQ-2094 | The plan's rule (a gap over two poll intervals between two `withLock` calls) cannot tell a sleeping machine from one long merge in the same process. A wrong line is worse than none. Answered 29 December 2026. |
| Q-3 | Why is `orch events` here and not held for PR 3 as the plan said? | REQ-2098 | The day file needs one reader on the day it lands, or the first batch is read with `tail`. The command is 20 lines over `read`. The plan's PR 3 question (a `--follow` stream) stays open. Answered 29 December 2026. |
| Q-4 | Why no `claim.stale` alert? | REQ-2095 | A stale claim is not an event: it is `orch status` reading a claim against a lane's state. The reporter's `stall` and `failed` alerts already fire on the lane state that makes a claim stale, and `orch status` prints the claim. One reading, two prints, no new event. Answered 29 December 2026. |
| Q-5 | Why does `protected-paths.cjs` carry the deny and not a new hook? | REQ-2092 | It already judges every write route (file tools, `Bash`, `PowerShell`, `mcp__*`) by spelling and by landing, and it is armed on `Bash`. A new hook would repeat its shell parser or miss the shell route, as `reviewer-write-guard.cjs` says it does. Answered 29 December 2026. |
