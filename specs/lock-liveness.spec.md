# Spec — lock-liveness: the orchestrator store's lock rule reads the holder's pid

Module: lock-liveness
Status: drafted under the autonomy mandate of 16 November 2026; George chose "Go: PR 0 now, then PR 1 and 2" on the
shared event channel plan on 29 December 2026 at 21:57Z

> PR 0 of the shared event channel plan (https://claude.ai/artifact/2B7vfLH26itEZLcwVXyRif, REQ-2090 and REQ-2093,
> D243). It changes one rule in `scripts/lib/orch-store.cjs` and adds one reader. The event log, the key and the
> seat events come in the next specs. Maintainer-only; it does not ship.

## Intent

Every orchestrator write runs under an O_EXCL lock file. The 2.3.0 rule takes a lock over when its file is older
than `staleMs` (60 s by default; 6 h for the merge lock). The rule reads no pid. Two things go wrong. A lock whose
holder was killed blocks the next writer until the age passes, which is 6 h for a merge. Two waiters that read the
same stale lock both unlink it and both create a new one, so two merges run at once. The rule has not failed in
a recorded run: the three lock faults of 29 December 2026 (the Library's `incidents-2026-12-29.md`) were the
benchmark driver's own `flock` files and a Harbor job folder, none under the kit's store. They showed what the kit's
rule would do in the same case, and that nobody could ask the store who held a lock without reading the files.

The lock body already names the holder's pid. This spec makes the rule read it. A dead holder is taken over at once,
by one waiter. A live holder is never taken over, however old the lock. A body with no pid keeps the age rule. One
command lists every lock with its holder, whether it runs, and what the rule does with it, and `orch status` prints
the same lines.

## Scope

- In: the rule in `withLock` (REQ-2090) · `pidAlive`, `parseLockBody`, `inspectLock`, `listLocks`, `lockLines` in
  `orch-store.cjs` · `orch locks [--json]` and the `locks:` lines of `orch status` (REQ-2093) · `tests/lock-liveness.test.mjs`.
- Out: a feature key (a defect fix does not wait for an experiment, D243) · any event line (the event log, the next
  spec, REQ-2089) · a change to the credit runner's own lock (`runner.lock` reads its pid
  already) · a heartbeat (the gates run synchronously, so a timer cannot fire while a merge holds the lock; the pid
  rule makes it unnecessary) · a change to `orch status --json` (its shape is an array of runs; the locks have their
  own `--json`).

### INVARIANTS

- Zero dependencies and Node 18. No `flock`, no socket, no daemon. The lock stays an O_EXCL file whose body is
  `<pid> <iso>`.
- A lock whose holder pid runs is never removed by another process, whatever its age or the caller's `staleMs`.
- A takeover runs under `<lock>.guard` (an exclusive file with the taker's pid) and removes the lock only if a second read under the guard still names the dead holder read before. Of two waiters that read the same dead holder, exactly one removes the lock, and neither removes a lock a new holder created in between.
- `orch locks` reads; it never removes a lock. A person who wants a lock gone kills its holder or deletes the file.
- A lock with no pid in its body (torn, or written before this rule) is handled as 2.3.0 handled it: taken over
  after `staleMs`.

## Actors

| Actor | Source |
|---|---|
| the store | scripts/lib/orch-store.cjs |
| the command | scripts/orch.mjs (`locks`, `status`) |
| the merge | scripts/lib/orch-merge.cjs (passes `waitMs` 2 s and `staleMs` 6 h; unchanged) |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2090 | `withLock(lockFile, fn, { waitMs, staleMs, alive })` reads the lock body when the exclusive create fails. A body `<pid> <iso>` (this module) or `{"pid", "at"}` (the credit runner) names the holder. When `alive(pid)` is false (`process.kill(pid, 0)` throws anything but `EPERM`), the lock is taken over at once: under `<lock>.guard` the body is read again and, if it still names that dead holder, the file is removed, and the loop tries the create again; a guard another waiter holds, a body that changed, or a lock that is gone means the loop looks again. A guard whose own holder died is removed by the same pid rule. On Windows an exclusive create or a read of a lock another process holds open or is deleting answers `EPERM` or `EBUSY`, not `EEXIST`: `withLock` reads that as a lock in flight and looks again until `waitMs` ends, then throws `LOCK_BUSY` naming the code. When the holder is alive, the lock is never taken over: after `waitMs` the caller gets `LOCK_BUSY` whose message names the pid and the seconds held, and whose `lock` field carries the inspection. When the body holds no pid, the lock is taken over after `staleMs` (default 60 s, `BUILDER_ORCH_STALE_MS`), as before. | the store | behaviour | George, 29 Dec 2026 19:58Z and 21:57Z; D237, D243; the plan's review finding 1 |
| REQ-2093 | `orch locks [--json]` lists every `*.lock` and `*.guard` file at the orchestrator root, under `runs/<run>/` and under `credit-targets/`, sorted by relative name. Each line reads `locks: <name> · <holder> · <s> s old (since <iso>) · <rule>`, where the holder is `pid <n> alive`, `pid <n> dead` or `no pid in the lock` and, where the rule is `next taker takes it over`, `held; never taken over while the pid runs` or `taken over after <staleMs> s`. With no lock the one line is `locks: none held`. `--json` prints an array of `{ name, pid, at, holder, ageMs, takeover }`. `orch status` prints the same lines after the loop lines, with and without runs. The command never removes a file. | the command, the store | behaviour | the plan's review finding 9; D240, D243 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2090a | REQ-2090 | assert | a lock whose body names a live pid, 90 s old | `withLock` from another process, `waitMs` 1.2 s | `LOCK_BUSY` naming the pid and the seconds held; the lock file still names the live pid; `fn` did not run |
| AC-2090b | REQ-2090 | assert | a lock whose body names a dead pid, 0 s old | two processes call `withLock` at once, each holding 400 ms | both succeed; their holds do not overlap (in, out, in, out); the lock and the aside file are gone after |
| AC-2090c | REQ-2090 | assert | a lock whose body is `dead` (no pid) | `withLock` at 10 s old, then at 120 s old, then with an empty body at 120 s | busy with `no pid in the lock, 10 s old`; taken over; taken over |
| AC-2090d | REQ-2090 | assert | this process, an exited child, a `process.kill` that throws `EPERM`, a JSON body | `pidAlive`, `inspectLock`, `parseLockBody` | alive, dead, alive; `pid` and `at` read from the JSON; a missing file inspects as null; a body `{"pid":"x"}` has no pid |
| AC-2090e | REQ-2090 | assert | a live holder's lock 7 h old | `withLock` with the merge's options (`staleMs` 6 h, short wait) | `LOCK_BUSY` after the wait; the lock stays |
| AC-2090f | REQ-2090 | assert | a dead holder's lock read once; then the file replaced by a live holder's body | `takeOverLock(lock, held)` | false and the live lock stays; with the dead body back, true and the lock is gone; a guard held by a live pid makes it false and stays; a guard with a dead pid is removed and the call returns false, the next call true |
| AC-2093a | REQ-2093 | assert | a store with no lock, then five lock files (live, dead, no pid, a JSON body, a guard) and a stray text file | `orch locks`, `orch locks --json` | `locks: none held`; five lines in name order with the right holder, age, since and rule; the text file is not listed; the JSON carries relative names and no absolute path |
| AC-2093b | REQ-2093 | assert | a store with one live lock and no run | `orch status` | the same `locks:` line once |

The existing AC of `tests/orch-state.test.mjs` ("a lock left by a killed process is taken over") still passes: its
body holds no pid and is 120 s old.

## Expected effect and measurement

No experiment. The fault bed is the test file, on ubuntu-latest and windows-latest. The one reading taken in use is
the day file of the next real batch once the event log lands: zero takeovers of a live pid, and every stall that a
person read from a lock file by hand before this rule is named by `orch locks`.

| Change | Expected | Pass line |
|---|---|---|
| REQ-2090 | a killed merge no longer blocks the next merge for 6 h; a live merge is never interrupted | AC-2090a, b, e green on both runners |
| REQ-2093 | "who holds this lock and is it alive" is one command | AC-2093a |

## API contract

No API contract. `orch-store.cjs` exports `pidAlive`, `parseLockBody`, `inspectLock`, `listLocks`, `lockLines` and
`DEFAULT_STALE_MS` beside `withLock`. `withLock` gains the option `alive` (tests only).

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-37 | the orchestrator store header, "a lock older than `staleMs` is taken over" (no spec clause; `orch-store.cjs` since 1.0) | a lock whose holder pid is dead is taken over at once by one waiter; a lock whose holder is alive is never taken over; only a body with no pid keeps the age rule | D243 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why a guard file and not a rename of the lock? | REQ-2090 | The first build used a rename as the guard. CI (ubuntu-latest, Node 18, 29 December 22:21Z) showed two waiters holding the lock at the same millisecond: the loser had inspected the dead lock, the winner renamed it away and created its own, and the loser's rename then took the winner's fresh lock, because a rename acts on the path and not on the file that was read. Under the guard the lock is read a second time before it is removed, so a lock that changed hands is left alone. The credit runner's guard is the same pattern. Answered 29 December 2026. |
| Q-2 | Why no heartbeat for the merge? | REQ-2090 | `orch merge` runs the gates with `execFileSync`; no timer fires while it blocks. The pid rule covers the case the heartbeat was for: a live holder is never taken over. Answered 29 December 2026. |
| Q-3 | Why keep the age rule for a body with no pid? | REQ-2090 | A torn body or a lock from 2.3.0 names no holder; the plan's 30 minutes would hold a writer for 30 minutes on a torn file that 2.3.0 freed in 60 s. The old rule stays for the old case only. Answered 29 December 2026. |
