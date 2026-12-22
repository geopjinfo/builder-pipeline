# Spec — accounts-usage-2: subscription usage windows, the resume time and the parked runner

Module: accounts-usage-2
Status: ratified
Ratified-by: George ("do them" on the peer audit, 21 December 2026; the text is ratified under the autonomy mandate of 16 November 2026; see Decision log)

> The second round of usage work for the accounts line. Source: the peer audit of 21 December 2026 (Library doc "Kit
> audit against other agent pipelines, December 2026", proposals 4 and 5) and the capacity governor's known gap: it
> reads a subscription account's usage from nothing, because a subscription has no gateway snapshot and `claude -p
> "/usage"` prints no percentage any more (KIT-DEF-8). It extends `specs/accounts.spec.md` (REQ-203, REQ-210) and
> `specs/capacity-reporter.spec.md` (REQ-1504, REQ-1506, REQ-1509). Maintainer-only; it does not ship.

## Intent

A Claude Code subscription reports its usage in one place the kit can read without a model turn: the status line.
Since 2.1.x the status line's JSON carries `rate_limits.five_hour` and `rate_limits.seven_day`, each with
`used_percentage` and `resets_at`, for Pro, Max and Ultra subscribers, in interactive sessions, after the first
response. A status-line command the kit composes into an account's own `settings.json` sees that JSON on every
turn and can write the numbers to a file beside the account. The accounts assessment then reads the file as one
more usage reader, the capacity governor's account cap reads the percentage as it reads a gateway snapshot, and
the governor learns one thing it never knew: **when** a held account comes back. The loop runner, which today holds
at 0 lanes for `holdMaxMinutes` and then stops, can park until that time instead.

Everything here is behind one key, `features.usageWindows`, `experimental-off`: with the key off, `accounts
install` composes no status line, the readers read no usage file, the record carries no resume time and the runner
holds as it did. The governor's rules are otherwise unchanged: a drop applies at once, a rise applies by one lane
after `riseAfterTicks` ticks (REQ-1506), the governor never signals a process (REQ-1513). The docs that said "it
lowers only" are corrected: they described the state before REQ-1506 landed.

## Scope

In: one status-line script; one reader in the accounts assessment and its default file; one composed setting per
subscription Claude Code account; one field in the capacity record and one hold rule in the loop runner; the docs.

Out: Codex and Antigravity usage windows (Codex has `rate_limits` in its own files, read by `codex-ratelimits`
already); a usage reading for API-key accounts (the gateway snapshot is theirs); a change to the soft limit rule
(REQ-1504); any signal to a running worker (REQ-1513 stands).

## Actors

| Actor | Role |
|---|---|
| the account owner | arms the status line by running `accounts install`; reads the usage in the readiness report |
| the capacity governor | reads the percentage and the reset time into the account cap and the record |
| the loop runner | parks until the resume time instead of stopping at `holdMaxMinutes` |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2047 | `hooks/claude-code/usage-snapshot.cjs` is a Claude Code status-line command. It reads the status-line JSON on stdin. When `rate_limits` carries a `five_hour` or `seven_day` window with `used_percentage`, it writes `--out <file>` atomically (write beside, rename) as `{ "kind": "statusline", "at", "version", "model", "fiveHour": { "usedPercent", "resetsAt" }, "sevenDay": { … }, "spendLimit"?, "promptCache"? }` with ISO times, numbers only, and prints one line: `usage 5h NN % (resets HH:MM) · 7d NN % · cache 0.NN`. Without `rate_limits` it writes nothing and prints `usage: unmeasured`. It always exits 0 and never throws to the host; a write failure prints `usage: not written (<why>)`. | the account owner | behaviour | intent, D171 |
| REQ-2048 | `accounts.parseStatuslineSnapshot(json, at)` reads a REQ-2047 file into a reading `{ percent, until, source: "measured", at, reader: "statusline", windows: { fiveHour: { percent, until }, sevenDay: { percent, until } } }` where `percent` is the higher window and `until` that window's reset. `snapshotReading` dispatches on `kind: "statusline"` for a `budget.file`; and with `features.usageWindows` on, a Claude Code account with no `budget.file` reads `<account dir>/usage.json` (`paths().usageFile`) when it exists. `renderUsage` appends the windows (`[5h 23 %, 7d 41 %]`) when a reading carries them. A reading older than `usageStaleMinutes` is not a reading (REQ-309 stands). | the capacity governor | behaviour | intent, D172 |
| REQ-2049 | With `features.usageWindows` on, `accounts install` composes `statusLine: { "type": "command", "command": "node \"<kit>/hooks/claude-code/usage-snapshot.cjs\" --out \"<usageFile>\"" }` into the settings of every Claude Code account that pays by subscription, and the plan names it. Gateway, free and API-key accounts get none (their usage is the gateway snapshot). With the key off, the composed settings are as before. The adapter doc says the status line shows numbers in interactive sessions only and after the first response, so a headless lane writes none: the reading then comes from the person's own sessions on that account. | the account owner | behaviour | intent, D173 |
| REQ-2050 | With `features.usageWindows` on, the account cap returns `resumeAt`: the earliest `until` among the accounts it did not count (a usage reading at or over the soft limit with a reset time, or a LIMIT or BUDGET hold with an `until`), else null. The record carries `resumeAt` (in `RECORD_FIELDS`) and the account line names it (`resumes at HH:MM`). The loop runner, held at 0 lanes with the held binding `accounts` and a `resumeAt` on the record, holds until `resumeAt` plus one interval, up to `features.usageWindows.resumeHoldMaxMinutes` (default 300), and then stops with the reason `capacity` as before; the hold row carries `resumeAt`. Without a `resumeAt`, or with the key off, `holdMaxMinutes` rules as REQ-1509 says. | the loop runner | behaviour | intent, D174 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2047a | REQ-2047 | assert | a status-line JSON with both windows | the script with `--out f` | `f` holds `kind: statusline`, `fiveHour.usedPercent`, `fiveHour.resetsAt` (ISO), `sevenDay`; stdout `usage 5h … · 7d …`; exit 0 |
| AC-2047b | REQ-2047 | assert | a JSON with no `rate_limits` | the script | no file; stdout `usage: unmeasured`; exit 0 |
| AC-2047c | REQ-2047 | assert | bad JSON, or an unwritable `--out` | the script | exit 0; stdout starts `usage:` |
| AC-2047d | REQ-2047 | assert | the written file | read | no string from the input beyond `version` and `model`; `promptCache` holds `hitRatio`, `misses`, `requests` when present |
| AC-2048a | REQ-2048 | assert | a REQ-2047 file with 5h 23 % and 7d 41 % | `parseStatuslineSnapshot` | `percent` 41, `until` the seven-day reset, `reader` `statusline`, both windows |
| AC-2048b | REQ-2048 | assert | the same file as `budget.file` | `snapshotReading` | the reading, no note |
| AC-2048c | REQ-2048 | assert | a Claude Code subscription account with no `budget.file`, `<dir>/usage.json` present, the key on | `usageReadings` | one `statusline` reading; with the key off, none |
| AC-2048d | REQ-2048 | assert | the reading | `renderUsage(used(reading))` | `41 % (measured HH:MM) [5h 23 %, 7d 41 %]` |
| AC-2048e | REQ-2048 | assert | `account-paths.paths()` | read | `usageFile` is `<account dir>/usage.json` |
| AC-2049a | REQ-2049 | assert | a subscription Claude Code account, the key on | `composeClaudeSettings` | `statusLine.type` `command`; the command names `usage-snapshot.cjs` and the account's `usage.json`; no `apiKeyHelper` |
| AC-2049b | REQ-2049 | assert | a gateway account, or the key off | `composeClaudeSettings` | no `statusLine` |
| AC-2049c | REQ-2049 | assert | `adapters/claude-code.md`, GUIDE | read | name the status line, `usage.json`, interactive sessions only |
| AC-2050a | REQ-2050 | assert | two accounts, one at 85 % with `until` T1, one blocked LIMIT until T2 later, the key on | `accountCap` | `lanes` 0, `resumeAt` T1, the line names `resumes at` |
| AC-2050b | REQ-2050 | assert | the same, the key off | `accountCap` | `resumeAt` null; the line as before |
| AC-2050c | REQ-2050 | assert | `govern` with that account cap | read | the record's `resumeAt` is T1; `RECORD_FIELDS` has `resumeAt` |
| AC-2050d | REQ-2050 | assert | the loop runner at 0 lanes, held binding `accounts`, `resumeAt` 2 intervals ahead, the key on | run (stub) | the pass runs after the resume; the hold row carries `resumeAt`; with `resumeAt` past `resumeHoldMaxMinutes`, stop `capacity` |
| AC-2050e | REQ-2050 | assert | `scripts/lib/profile.cjs`, the template, FEATURES.md, GUIDE | read | `usageWindows` `experimental-off`, `resumeHoldMaxMinutes` 300, experiment `§30`; GUIDE says the governor lowers at once, raises one lane per `riseAfterTicks`, holds the runner, never signals |

## Expected effect and measurement

Written before the run. The measurement is a recorded hold on the Linux machine: a loop on a subscription account
whose five-hour window is near its limit, with the key on and the status line armed in a person's own session.

| Change | Expected | Keep rule |
|---|---|---|
| REQ-2047, REQ-2048 | the readiness report shows a measured percentage for the subscription account within one turn of a person's session | one measured reading in the record within `usageStaleMinutes` of the session's turn |
| REQ-2050 | a loop held by the account's window resumes at the reset instead of stopping at 60 minutes | one recorded hold row with `ended: pass` and `resumeAt` within one interval of the reset |

## API contract

No API contract — one status-line script, one reader, one composed setting, one record field.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | the module adds no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-14 | capacity-reporter REQ-1507 | the record carries one more field, `resumeAt` (null unless REQ-2050 sets it) | D174 |
| AM-15 | capacity-reporter REQ-1509 | the hold limit is `holdMaxMinutes`, or `resumeHoldMaxMinutes` when the record carries a `resumeAt` and the key is on | D174 |
| AM-16 | GUIDE § Capacity governor | "It lowers only. It never raises a cap" is replaced: a drop at once, a rise by one lane per `riseAfterTicks`, a hold of the runner, never a signal | D174 |

## Open questions

| Id | Question | Answer |
|---|---|---|
| Q-1 | Should the status line also write the reading into the gateway snapshot format so the readers stay one? | No: the two files mean different things (a spend against a budget; a window against a reset). One reader each, one `used` block. |
| Q-2 | Can a headless lane write the file itself? | Not today: the status line renders in interactive sessions only. The person's own session on the account is the writer; the doc says so. |

## Decision log

Kit decision ids continue the kit's own sequence (D170 was the last, in `specs/pipeline-cost-5.spec.md`). The peer
audit's proposed decisions D171 to D175 are the audit document's own numbering; D171 (adopt the list) and D174
(governor raise and park) map to this spec, D172 and D173 to the fourth-01 batch, D175 to `specs/pipeline-cost-4.spec.md` REQ-2039.

| Id | Date | Decision | Why |
|---|---|---|---|
| D171 | 2026-12-21 | The status line is the usage source for a subscription Claude Code account; a script the kit composes writes the numbers to `<account dir>/usage.json` | the only place a subscription's windows are readable without a model turn; `claude -p "/usage"` lost its percentage (KIT-DEF-8) |
| D172 | 2026-12-21 | One reader, `statusline`, beside `usageCommand`, `snapshot` and `codex-ratelimits`; the higher window is the percentage, its reset the `until` | the soft limit rule reads one percentage; the window that binds first is the one that matters |
| D173 | 2026-12-21 | `accounts install` composes the status line for subscription accounts only, behind `features.usageWindows` | a gateway account's usage is its budget snapshot; new behaviour ships experimental-off |
| D174 | 2026-12-21 | The record gains `resumeAt`; the runner parks until it, up to `resumeHoldMaxMinutes` (300); the governor's docs say what it does since REQ-1506 | a loop that stops at 60 minutes on a five-hour window loses the rest of the window; the raise rule exists and the docs denied it |
