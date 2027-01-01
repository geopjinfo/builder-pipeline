# Changelog — builder kit

All notable changes to the kit. Format: [Keep a Changelog](https://keepachangelog.com); the kit
versions independently of any project it is pasted into.

## [Unreleased]

### Changed

- EXPERIMENTS §33 and the README evidence table carry batch deepswe-01 (1 January 2027): on DeepSWE v1.1, the first
  public bed where plain Claude Code is not saturated (5 of 15), the 2.5.0 assurance install resolved 4 of 15 at 1.16
  of plain Claude Code's cost and the plain default 7 of 15; no measured solve-rate benefit on this bed, cost within
  bound. No code change.

## [2.5.1] — 2027-01-01

Measured: none — package metadata and two test timing fixes; no shipped code changes, so no batch was run.

### Changed

- `package.json` carries `keywords`, `homepage` and `bugs`, so the npm page lists the search terms, the project page and
  the issue tracker. No code change. Test: `tests/package.test.mjs`.

### Fixed

- `tests/accounts-usage-2.test.mjs` AC-2050d: the parked-runner test raised the capacity record 600 ms after the test
  started, and on a loaded Windows runner the loop runner took longer than that to start, so its first read saw one lane
  and the pass ran with no hold (CI on v2.5.0, node 18 / windows-latest). The test now watches the runner's output and
  raises the record when the runner says it is parked, with `resumeAt` a minute ahead. No shipped code changes.
- `tests/event-bus.test.mjs` AC-2090f: the lock holder held for a fixed 3 s from its own start, and on a loaded ubuntu
  runner the waiter's start-up ate most of it, so the waiter waited under 1 s and wrote no `lock.wait`. The holder now
  counts its 1.5 s hold from the moment the waiter says it is about to wait. No shipped code changes.

## [2.5.0] — 2026-12-31

Measured: EXPERIMENTS §33, eleventh-01: 47 of 50 solved, 0.84 USD per run. That batch measured the plain install, the
default since 2.4.0, as its own arm on the third bed against 48 of 50 at 0.75 USD for one hand-written conventions
file; both keep rules missed by a margin inside seed noise, so the plain default stays as 2.4.0 shipped it. The one
default this release changes, `features.eventBus`, stands on §32: fault bed 20 of 20 on Linux and on Windows,
`withLock` overhead p95 0.06 ms with every acquire logged, 0 interleaved or half lines, and one real `orch` run of two
lanes with 87 events, 0 dropped and 0 corrupt (D249, D250).

### Changed

- **The event channel is on by default (`specs/event-channel.spec.md` REQ-2097; D249; EXPERIMENTS §32).**
  `features.eventBus` reads `on` in the registry and the template, `lockEvents: "faults"` and `seatEvents: true` as
  before: every install writes the store's lock and claim faults to `<orch root>/events/<day>.jsonl` and the seats'
  dispatch and return lines to the run's own log. An install that set the key keeps its value. Measured on §32: fault
  bed 20 of 20 on both runners, 0.06 ms per acquire at most, 0 dropped and 0 corrupt over a real run.

### Fixed

- **`tests/lock-liveness.test.mjs` AC-2093a accepts an age of 21 s.** The test ages a lock file 20 s and the `orch
  locks` spawn can take over a second on Windows, so two of twenty Windows runs read `21 s old` and failed. Test only;
  no kit code changes.

## [2.4.0] — 2026-12-30

Measured: EXPERIMENTS §33, public-04: 191 of 200 solved, 0.12 USD per run. That batch measured plain Claude Code
with one short conventions file, the layout this release makes the default; the pipeline, now the assurance mode,
stands on §31 (tenth-01: 50 of 50, 0.93 USD per run) and on Codex on §33 (codex-02: 50 of 50 against 40 of 50 for
bare Codex). The plain install itself is the arm `E-plain` of the next third-bed batch (D248).

### Changed

- **The plain install is the default; the pipeline is the assurance mode (`specs/plain-default.spec.md` REQ-2100 to
  REQ-2104; D244 to D247; AM-41 to AM-43; EXPERIMENTS §33).** `unpack` writes one conventions block of at most 12
  lines into the tool's instruction file (run the tests and the typecheck, a test per behaviour, no new dependency,
  the code style, human authors, where the project facts are, how to install the pipeline), `PIPELINE_PROFILE.md` and
  the lock, and nothing else. `unpack --assurance` installs the kit as 2.3.0 did. The lock records `install.mode`; a
  lock from before this release reads as `assurance`, `upgrade` repeats the mode, `upgrade --plain` keeps the kit
  files as `kept (outside the install mode)` and `--prune` removes them after a backup. `verify` prints the mode and
  reads SKIP for the pipeline checks on a plain install. `--tools`, `--lean`, `--smart`, `--no-smart`, `--extras`,
  `--experimental` and `--models` imply `--assurance`; `--plain` beside one of them is a usage error. The install on
  `--tool codex` says that the kit on Codex measured a solve-rate gain and that `--assurance` installs it. The
  `builder-init` skill asks for the mode and recommends plain. Why: four batches on a public bed found plain Claude
  Code with a short conventions file resolving 85 to 96 percent of 257 tasks at one run and no measurable kit gain;
  the one measured gain is on Codex (50 of 50 against 40 of 50). Install bytes: the assurance mode is unchanged
  (611,097 measured, cap 625,000); the plain install is under 40,000. Tests: `tests/plain-default.test.mjs`; every
  earlier install test passes `--assurance`.
- **EXPERIMENTS §33 and the §27 low-tier row.** The five batches of 28 to 30 December 2026 (public-01 to public-04,
  codex-02) with their ids, paths, counts, costs and pre-registered rules; `lowTierAuditors` stays `experimental-off`
  (cost 1.03 of E against the bar 0.87). The README evidence table carries one row per batch.

### Fixed

- **The orchestrator lock rule reads the holder's pid (`specs/lock-liveness.spec.md` REQ-2090; D243; AM-37).** A lock
  whose holder was killed is taken over at once, by one waiter (the takeover runs under `<lock>.guard` and reads the
  body a second time before it removes the file, so two waiters can no longer both remove it, and a waiter never
  removes a lock a new holder created while it was reading). A lock whose holder runs is never taken over, however old the file;
  before, any lock older than 60 s (6 h for the merge) was removed, pid or no pid. A body with no pid keeps the age
  rule. `LOCK_BUSY` names the pid and the seconds held. No feature key; nothing else changes. Tests:
  `tests/lock-liveness.test.mjs` (both CI runners).

### Added

- **`orch locks [--json]` (REQ-2093).** Every lock file under the orchestrator store with its holder pid, alive or
  dead, age and what the rule does with it; `orch status` prints the same `locks:` lines. The command never removes a
  file.
- **The event channel (`specs/event-channel.spec.md` REQ-2089, REQ-2091, REQ-2094, REQ-2096 to REQ-2098; D235 to
  D242; AM-38, AM-39; EXPERIMENTS §32).** `features.eventBus` (`experimental-off`): one append-only envelope for the
  orchestrator store's lock and claim events, written to `<orch root>/events/<YYYY-MM-DD>.jsonl` by one `writeSync`
  on an append descriptor that never throws, never interleaves and never retries a short write (a dropped line is
  counted and the next line says so). `lockEvents: "faults"` writes waits over 1 s, busy, takeovers and holds over 1 s;
  `"all"` adds every acquire. `orch events [--run <run>] [--kind a,b] [--since <iso>] [--max <n>] [--json]` reads the
  day files and the run's own log merged by time, maps the 1.0 `{at, type}` lines, and counts corrupt and
  unrecognised lines. `orch status` prints a `claims: stale` line per claim nothing live holds. `run-sweep` lists day
  files older than `keepDays` and moves them to the trash by rename. Off: the module is never loaded and nothing is
  written (a scripted sequence writes the 2.3.0 tree). No signature: every writer runs as one user on one machine, so a
  key would prove nothing (D241). Tests: `tests/event-bus.test.mjs` (eight concurrent writers on both CI runners).
- **Seat events, the seat-log deny, the lock alert and `orch why` (`specs/event-channel.spec.md` REQ-2092, REQ-2095,
  REQ-2099; AM-40).** With `features.eventBus` on, the foreground guard writes `seat.dispatch` and the handback gate
  writes `seat.return` (verdict, missing lines, elapsed ms) to the run's own `events.jsonl`, each with its own
  appender; `seatEvents: false` turns that off. `hooks/protected-paths.cjs` denies a seat any write to a `*.jsonl`
  under the runs folder, file tool or shell, while the key is on. The reporter's `alertOn` accepts `lock`: one line per
  `lock.takeover` or `lock.busy` from the day files. `orch why <run> <lane> [--json]` prints one lane's status, claims,
  locks and its lines from both logs. Off: nothing changes. Install: 619,845 bytes against the 625,000 cap (the three hooks grew by 8,566). Tests:
  `tests/event-bus-seats.test.mjs`.

## [2.3.0] — 2026-12-28

Measured: EXPERIMENTS §31, tenth-01: 50 of 50 solved, 0.93 USD per run. That batch measured the default install of
2.2.0, which 2.3.0 does not change: every key this release adds is `off`. The batches the 2.3.0 plan names (the hard
public bed, the Codex batch, the low-tier batch) have not run yet; their rows and any default they change come in a
later release (D234).

### Added

- **The pipeline progress report (`specs/progress-report.spec.md` REQ-2087; D222).** `npx --no-install builder-pipeline
  run progress-report [--open] [--out <path>] [--json]` writes `<paths.boards>/progress.html`, one self-contained page
  for the whole project: the module boards with a progress bar from the Status column, open rows, blocking findings
  and a link to each rendered board page; the seats and lanes that run now with seat, model, module, phase, start and
  elapsed time; the next phases of each open run, the queued lanes and the gate queue; per run the active track, the
  last gate, the hand-back verdict and the report-gate state; and the planned flow of the active track as one inline
  SVG, each phase done, running, passed, pending or skipped, with its seats. The markdown boards stay the truth; an
  absent record renders as absent, never as zero. `features.progressReport` (off by default) makes `board-watch`
  re-render the page on every sweep that finds it older than a board, a run record or an orchestrator state file;
  the command runs with or without the key. The page renders in under 1 s on fifty modules. Installed bytes of the
  default Claude Code install: 599,651 from 599,397 (+254: the template's key line and the lock). Tests:
  `tests/progress-report.test.mjs` (fixtures of zero, one, five and fifty modules).

### Changed

- The default-install cap of `tests/pipeline-cost-4.test.mjs` (AC-2037d) moved to 630,000 bytes for the 2.3.0 lanes and is
  re-pinned at 625,000 in the release (`specs/plan-approval-scan.spec.md` AM-36): main measured 599,225, and the lanes add hook code
  under `.claude/hooks/` and scripts that no session loads; the prefix `prefix-check` measures is unchanged.
  The merged 2.3.0 install measures 611,097 bytes (2.2.1: 599,225; +11,872); 625,000 is that figure plus about
  2 percent headroom, the same rule as AM-21 and AM-29.

- **The Codex target stays a native target (`specs/codex-target.spec.md` REQ-2074; D214).** The kit's goal is a
  tool-generic pipeline, so the legacy label of REQ-2039 and the promise to remove `codex` in the next major release
  are withdrawn: `unpack --tool codex`, `upgrade` and `doctor --tool codex` print no legacy line, and README, FEATURES,
  UNPACK, `adapters/codex.md` and EXPERIMENTS §28 name `claude-code`, `codex` and `antigravity` the three native
  targets. Codex has no hook for the foreground guard or the hand-back gate, so its pointer block in `AGENTS.md`
  carries both rules in words (every seat in the foreground, the session never ends its turn while a seat runs;
  `handback-check` after every builder return, a refusal is not a pass), and the adapter's last table says what the
  four Claude Code hooks become there. `prefix-check --tool codex` now counts the `.codex/agents/*.toml` seats. The
  router, the FIX and ADDITIVE playbooks, `size-task` and `handback-check` are proven byte- and exit-code-equal on a
  Codex install (fixtures under `tests/fixtures/codex-pipeline/`). Measurement: the 2.3.0 plan's Codex batch, kit on
  Codex against bare Codex. Tests: `tests/codex-target.test.mjs` AC-2074a to AC-2074i; `tests/pipeline-cost-4.test.mjs`
  REQ-2039 rows amended (AM-34).
- **`prefix-check` prints the always-on figure apart from the on-invoke skill (REQ-2077; D214; EXPERIMENTS §29).**
  Two lines before `PREFIX:`: `ALWAYS-ON: <bytes> bytes (~<tokens> tokens)` for the pointer block, which the host
  reads on every turn, and `ON-INVOKE:` for the pipeline skill, read when it triggers; `--json` carries `alwaysOn`
  and `onInvoke`; `--max-always-on-tokens N` exits 1 over N tokens. A comparison between installs uses the always-on
  figure, a comparison between runs `PREFIX:`. The default install's block is about 454 tokens; the test holds it
  under 2,000. Tests: `tests/codex-target.test.mjs` AC-2077a to AC-2077d.

### Added

- **Resume at the reset time (`specs/reset-resume-cost-pr.spec.md` REQ-2075; D225).** `features.orchestrator.resetResume`
  (default `false`): the orchestrator reads a reset time from a seat's output (`resets_at` in a JSON body or a
  `rate_limits` list, "usage limit reached, resets at 15:00 UTC", "resets in 2 hours") on the lane's finish notice and
  on `orch usage-read`, holds the account until it (`orch status`: `held until <time> (resets_at)`; `orch next`:
  `RESET-HOLD <account> until <time>`), sets the 429 record's `until` to it (`record429({ resetsAt })`) and the credit
  runner waits to it. A past or unreadable time falls back to the back-off; off, nothing is read. Tests:
  `tests/reset-resume-cost-pr.test.mjs` AC-2075a to AC-2075f (a replay of 20 limit events: 0 retries before the reset,
  no hold past the reset plus 60 s).
- **One cost line per pull request (REQ-2079; D226).** `cost-window --pr <n>` prints `PR #<n> · <k> runs (<keys>) ·
  $<total>` from the runs whose `run.jsonl` carries `pr: <n>` (`run.start`, `run.end` or a `pr` event), priced through
  the configured reader over each run's window; a run the reader cannot price in full makes the line `unmeasurable:
  <reason>` with the priced part named. `--transcripts <dir>` now points either reader at a directory. `ledger-row board`
  appends a `Cost` column while `features.costAccounting` is on. The reading lives in `scripts/lib/run-cost.cjs`.
  Tests: AC-2079a to AC-2079c.
- **The seconds the hand-back checks add (REQ-2083; D227).** `bite-check`, `test-edit-check` and `track-check` results
  carry `elapsedMs`; `handback-check` writes `elapsedMs: { bite, testEdits, track, total }` into `handback.json` and
  prints `TIME: checks <s> s (...)` before the `HANDBACK:` line; `cost-window --pr` sums the total per run as `checks <s>
  s`. EXPERIMENTS §28 names the figure the next batch reads (median seconds per run, share of the run time; no bar).
  Tests: AC-2083a, AC-2083b. Installed bytes of the default Claude Code install: 599,807 (main 599,225; +582, the
  skill texts and the lock).
- **The auditors and the tester on the low model tier (`specs/low-tier-auditors.spec.md` REQ-2080; D219, D221;
  EXPERIMENTS §27, not yet measured).** New `experimental-off` key `features.lowTierAuditors` (`seats` defaults to
  `standards-auditor`, `security-auditor`, `vuln-auditor`, `invariant-auditor`, `module-tester`): while it is on,
  `unpack` and `upgrade` render those seats with `tier: low`, so their model line is the low tier's model
  (`--models low=`, §16 `models.low`, else the target's low default: `haiku` for Claude Code); the planner, the
  builder and the reviewer keep their tiers; the personas on disk are untouched; the install prints one
  `low tier (features.lowTierAuditors):` line. `run seat-models` expects the low model for those seats, gains
  `--tiers` (one `tier: <seat> <tier>` line per installed seat) and `lowTier` in its JSON; §16 `models.low` joins the
  registry and the template. Off, every installed agent is byte-identical to before; the default Claude Code install
  grows by 477 bytes (599,225 to 599,702, the template's new line and sentence). The measurement runs on the public
  hard bed (arm `E-low` against `E`). Tests: `tests/low-tier-auditors.test.mjs`.
- **A stored plan approval (`specs/plan-approval-scan.spec.md` REQ-2076; D217).** `run plan-approve <key> --by <name>
  [--plan <file>]` writes `<paths.runs>/<key>/plan-approval.json`: the approver, the file (plan.md, else brief.md),
  the sha256 of its text with line endings normalised, the time and the track; `--check` prints `PLAN-APPROVAL:
  approved by …` (exit 0), `missing` or `stale` (exit 1), or `planApproval: not configured` (exit 3). New §16 key
  `features.planApproval` (`off`; `tracks` FULL, ADDITIVE). With the key on, the foreground guard denies a
  `module-builder` dispatch whose header reads a gated `TRACK:` while the run it names has no approved record, and
  the report gate asks for a `Needs a human` row naming the approval; the full skill's Phase 1 and the ADDITIVE
  playbook run the check before the builder. SMALL, MEDIUM, SOLO and FIX are unchanged. Default Claude Code install:
  +8,353 bytes of hook code under `.claude/hooks/` that no session loads; the prefix is unchanged. Tests:
  `tests/plan-approval-scan.test.mjs` (AC-2076a to AC-2076f).
- **`unpack --scan` and `upgrade --scan` (REQ-2078; D218).** After the install, the skill scanners this machine has
  run over the installed skill folders: `claude plugin validate <dir> --json` when the `claude` CLI is on PATH and
  `skillspector scan <dir> --recursive --no-llm --format json` when SkillSpector is. One row per finding, then a
  count; a scanner that is absent says `not on PATH — not run`; exit 0. `--scan=strict` exits 1 on any finding and
  when no scanner ran. Nothing is bundled, nothing runs without the flag, the lock does not record it. UNPACK.md § Scan
  the install states what each scanner reads and the published limits of static skill scanning; a seeded ten-file
  fixture set for a scanner trial is under `tests/fixtures/skill-scan/`. Tests: `tests/plan-approval-scan.test.mjs`
  (AC-2078a to AC-2078e).
- **`board-import` reads BMAD epics and OpenSpec changes (`specs/spec-import-evidence.spec.md` REQ-2081; D231).**
  `--format openspec` takes a change folder (`openspec/changes/<name>/`) or its `tasks.md`: one row per `- [ ] 1.1 …`
  line, the task number in Cites, the section heading and the proposal's title as notes. `--format bmad` takes an epic
  folder, its `tickets/` folder or its `tickets.toml`: one row per `[[entry]]` joined to its `story-`, `bug-` or
  `spike-*.md` leaf file by id, then the leaf files the breakdown does not list; Cites holds `<type> <id>` and every
  id in `covers` (`REQ-12`, `E01-REQ-03`); `done` is DONE, `dropped` DROPPED, `in-progress`, `blocked`, `in-review`
  and `built` IN-PROGRESS with a `⚠ CONFIRM` note (BMAD stops at `built`), the rest PLANNED. A TOML or frontmatter
  line outside the read subset, an entry of another type and a plan file are unmapped, never guessed. Fixtures under
  `tests/fixtures/board-import/`. Tests: `tests/spec-import-evidence.test.mjs` AC-2081a to AC-2081g.
- **`check-ledgers` LG-7, the `Measured:` line (REQ-2082, REQ-2088; D232).** New `off` key `features.measuredLine`
  (`file`, `since`): every CHANGELOG release at or above `since` carries one line `Measured: …` naming the EXPERIMENTS
  section, the batch, the solved count and the USD per run, or `Measured: none — <why>`; a release without it, with two,
  or with one that lacks a part is LG-7; a missing changelog is LG-0. `--changelog <file> [--measured-since <version>]`
  reads the rule with no profile. With the key off the gate prints what it printed before. The kit's own profile turns
  the rule on from 2.3.0. Tests: AC-2082a to AC-2082f.
- **README § Evidence table and CI badge (REQ-2084; D233).** One row per measured batch, third-01 to tenth-01, with the
  date, the bed, each arm's solved count, the USD per run and the EXPERIMENTS section; the badge block gains the
  repository's workflow status badge, computed from `package.json` `repository` and the one workflow file. Tests:
  AC-2084a to AC-2084c.

## [2.2.1] — 2026-12-28

### Changed

- **README for the npm page.** The top of the README says what the kit is, who it is for, how it works (one flow
  diagram) and why to use it, with the §31 measurement (50 of 50 runs at 0.93 USD against 48 of 50 at 0.75 for a plain
  `CLAUDE.md`). The install gives the registry form first (`npm i -D builder-pipeline`, the name is registered by the
  2.2 publish; DL-11 done) and the git-tag form beside it; the setup prompt takes `npx builder-pipeline@<version>
  bootstrap`. Test: `tests/toolkit-distribution.test.mjs` AC-505.

## [2.2.0] — 2026-12-27

### Changed

- **The smart install is the default (`specs/pipeline-smart-6.spec.md` REQ-2071, REQ-2072; D212; EXPERIMENTS §31).**
  `unpack` installs the router as the pipeline skill with `full-pipeline.md` beside it; `--no-smart` installs the
  full skill as the pipeline skill; `--smart` stays accepted; `upgrade` repeats what the lock recorded, so an install
  that chose the full skill keeps it until `upgrade --smart`. `features.foregroundGuard`, `taskCapture`,
  `handbackGate` and `reportGate` default to `on` in the registry and the template; their hooks stay copied, never
  armed, and the Claude Code install prints one line naming the four keys and the Settings block of
  `adapters/claude-code.md`. Measured on the full third bed (benchmark tenth-01): 50 of 50 solved at 0.88 of the
  default install's cost and 0.34 of its tokens.
- **The report gate holds a refused verdict without its `Needs a human` row on the second stop too** (REQ-2073, D213):
  at most twice per run, counted in `<run>/report-gate.json`; the reason spells the row shape. The router, the full
  skill and the FIX and ADDITIVE playbooks say the row is literal, not prose. Tests: `tests/pipeline-smart-6.test.mjs`.
- EXPERIMENTS §31: the fifth smart round is measured (benchmark ninth-01, the same 30 cells): the false test-edit
  refusal is gone from every cell, solved 30 of 30, weak 0.60 per run; cost 1.27 USD and turns 19.1 miss their bars.
  The four keys stay experimental-off (D210).
- **`test-edit-check`: a test edit the brief asks for is `ADAPTED-TEST:`, recorded, not refused
  (`specs/pipeline-smart-5.spec.md` REQ-2070, AM-30; D209; EXPERIMENTS §31 fifth round, not yet measured).** When the
  brief allows existing tests to be updated in words ("update those tests", "except where a test asserts", "existing
  tests may be updated", a `Test edits: allowed` line), a modified test file the brief does not name that lost no
  test case prints `ADAPTED-TEST: <file> (<n> line(s) changed, no test case removed; the brief allows it: "<sentence>")`
  and exit stays 0; the JSON and `handback.json` carry `adapted` and `allows`. A lost case, a deleted or renamed file
  and a brief without such a sentence read as before. On the eighth-01 cells the check refused 30 of 30 hand-backs on
  edits the task asked for, while the grader read no tampering.
- EXPERIMENTS §31: the fourth smart round is measured (benchmark eighth-01, 30 cells on the three tasks that carried
  the pooled misses: solved 30 of 30, 0 seats stopped, 0 refusals carried as a pass; cost 1.26 USD and weak 1.07 per
  run miss the same-task bars). The four keys stay experimental-off (D208).

### Added

- **Smart mode, fourth round: the seat stays in the foreground, the brief is the task, one hand-back command and the
  walk (`specs/pipeline-smart-4.spec.md` REQ-2065 to REQ-2069, AM-26 to AM-29; D203 to D207; EXPERIMENTS §31, not yet
  measured).** The foreground guard answers a `Task` or `Agent` call that leaves `run_in_background` out with
  `updatedInput` setting it false (the host's default is the background; six third-bed seats were stopped 600 seconds
  after the session's last turn); the adapter settings block raises `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS` to one hour.
  The report gate blocks a stop while `background_tasks` holds a running subagent, and when the run folder holds
  `handback.json` or `walk.md` the last message must carry `HANDBACK: clean|refused` (a refusal with `Needs a human`)
  and one `WALK n:` line per item. New `experimental-off` key `features.taskCapture`
  (`hooks/claude-code/task-capture.cjs`, `UserPromptSubmit`): the session's first prompt is written byte for byte to
  `<paths.logs>/tasks/<session>.md` and, when no run is open, to `<paths.runs>/task.md`; the router appends that file to
  brief.md, so the brief is the task and never a summary. The dispatch header gains `BRIEF-PATH`, which the seat opens
  first; a dispatch never carries a shell placeholder. New free check `run handback-check --since <base> --brief <file>
  [--run <key>] [--track <T>] [--command …] [--medium] [--solo] [--shared …] [--json]`: bite-check, test-edit-check and
  track-check in one process, `ADAPTED:` for a weak test that existed at the base, `LITERAL-MISSING:` for a quoted name
  the diff does not carry, the walk list (`walk.md`: one item per expected sentence, a sweep mark, a control item on
  FIX tracks), `handback.json`, last line `HANDBACK: clean` (exit 0), `refused` (1), error (2) or not configured (3).
  `size-task` prints `--task` as an alias of `--brief` and its JSON carries `sentences`. The playbooks run the one
  command and carry the walk; the builder persona opens the brief first and keeps every quoted name literally. Caps:
  router 90 lines and 7 KB, FIX and ADDITIVE playbooks 10 KB, skill 420 lines, install 600,000 bytes.
- **Smart mode, third round measured (EXPERIMENTS §31, D200).** sixth-01: `--smart` at f7ae5ef solved 47 of 50 at 0.89
  USD per run against E's 50 of 50 at 1.05 (0.85 times E, weak assertions 0.88 against 1.74, planner 0 of 50,
  `full-pipeline.md` loaded in 0 cells). seventh-01 replicated it: 46 of 50 at 0.91 USD. Pooled, 93 of 100 solved against the pre-registered 96 while every
  cost rule held (0.86 times E). The default install stands; the removal the pre-registered rule asked for (D201, D202) was set
  aside by George (D203): `--smart` stays experimental-off while the faults behind the misses are fixed (pipeline-smart-4).
- **Smart mode, third round: the brief verbatim, the ADDITIVE playbook and bite-check per test case
  (`specs/pipeline-smart-3.spec.md` REQ-2062 to REQ-2064; D197 to D199; EXPERIMENTS §31).** The router writes a
  text task into brief.md whole, with `Size hint: none` unless the task carries one; `size-task` sets a hint line
  aside on `Human: none` when the brief carries its own evidence (`hintSetAside` in the JSON, `hint <WORD> set aside`
  in the line). New steps-only playbook `skills/references/track-additive.md` for the smart install: the planner only
  when a decision about what to build is open, the builder with `PLAN-PATH none (ADDITIVE)`, one auditor by the domain
  the change touches; `size-task` loads it for ADDITIVE and the router's SMALL and MEDIUM escalations go there; the
  default install's full skill keeps the full playbook on ADDITIVE. `bite-check` adds the TAP reporter to a node test
  command, lists every case that passes at the base inside a failing file as `WEAK: <file> › <case> passes at <base>`
  (JSON `weakCases`, `cases`), and without `--command` or `commands.affected` derives the command from the project's
  `node --test` script (`commands.tier` or the package.json `test` script). The hand-back gate reads the case shape.
- **Smart mode, second round: the FIX reading, the FIX playbook, the test-edit check and the report gate
  (`specs/pipeline-smart-2.spec.md` REQ-2056 to REQ-2061; D184 to D191; EXPERIMENTS §31).** `size-task` reads two
  or more enumerated findings, each with its expected behaviour or a reproduction, as FIX (exit 4,
  `load: references/track-fix.md`); a numbered bold item counts only when its own block states the expected
  behaviour. It counts the repository's module directories the brief uses by name (`--repo <dir>`, default the
  project root; `--no-repo`): a path, route or whole backtick span once, a plain word in its on-disk form twice; a
  layer name from a path only; a sentence-final word, a file basename, a dotted event name or a URL is not a mention.
  Its JSON carries `trackLine`, `findings` and `named.modules`. `track-check` reads `src/modules/<name>` as the
  module `<name>`. New steps-only playbook `skills/references/track-fix.md`: the finding list as the board, the
  builder with `PLAN-PATH none (FIX)`, the orchestrator's tiers, the tester only for a finding no added test asserts,
  one auditor only when a finding names its domain and no added test asserts it, the reviewer only after an auditor
  finding or a retried hand-back, the pack only on a human-only change; the router and the full skill point at it.
  The router pins `Base: <git rev-parse HEAD>` in state.md before any edit and writes a text task into the brief
  verbatim. New free check `npx --no-install builder-pipeline run test-edit-check --since <base> [--brief <file>]
  [--json]`: the test-folder files a diff changed, read as the benchmark grader reads them (`UNNAMED-TEST:`,
  `DELETED-TEST:` for a test or a fixture, `RENAMED-TEST:`, a named file that lost a case: exit 1; `HELPER-EDITED:`,
  `EXTENDED:` with a rewrapped import allowed, `NAMED-TEST:`); part of the hand-back check on every track.
  `features.handbackGate.refuseWeak` (default true, inside the experimental-off key): the `SubagentStop` hook also
  blocks a hand-back whose bite-check line names a `WEAK:` test file or a count above zero, in bite-check's own
  shapes. New `experimental-off` key `features.reportGate` (`hooks/claude-code/report-gate.cjs`, a `Stop` hook):
  while a run is open, or always with `scope: "project"`, the session's last message must carry `Track:` and
  `Phases:`; it reads the transcript's last message as the lines that share one `message.id`, skips a subagent's
  line, and asks for one more message; copied, never armed. The router and the skill state the header rule first;
  the seat rule stands first and a seatless run writes `SEAT RULE BROKEN`; the builder returns `tests added:`.
  Measured before the run: the sizer reads FIX on 9 of the 10 third-bed briefs (was SMALL on 8). Against the 88
  fourth-01 kit cells that recorded a track, 49 agree; 34 recorded a higher track (an escalation); 5 a lower one. A
  FIX run on the smart install reads 16,012 bytes before its first dispatch. The default install reads 40,962.
  Tests: `tests/pipeline-smart-2.test.mjs`.

- **Smart mode: size the task first, then load one playbook (`specs/pipeline-smart.spec.md` REQ-2051 to REQ-2055;
  D175 to D179; EXPERIMENTS §31).** New free check `npx --no-install builder-pipeline run size-task --brief <file> |
  --text "<brief>" [--medium] [--solo] [--protected a,b] [--json]`: the track a brief supports before its diff
  exists, from its `Track:` or `Size hint:` line, its phrases and the files it names, as `SIZE: <track> — <reason>`
  and `load: <playbook>` (exit 0 SOLO or SMALL, 3 MEDIUM, 1 a track that loads the full playbook); nothing named is
  SMALL, the floor `track-check` measures after the builder returns. `unpack --smart`: the pipeline skill is a short
  router (`skills/smart/build-module-pipeline.md`, the same name and trigger) that loads the profile, runs
  `size-task` and reads one playbook: `references/track-small.md` (SOLO, SMALL), `references/track-medium.md`
  (MEDIUM) or `full-pipeline.md`, the whole pipeline installed beside the router and read only when the size says so
  or a small run escalates. The lock records `install.smart`, `upgrade` repeats it, `--no-smart` returns to the full
  skill. The two track playbooks (steps only; the reasons stay in `references/sizing.md`) install in every install
  and the full skill points at them. `prefix-check` reports `smart: true` on a smart install and counts the companion
  file under `references`. Measured before the run: the SMALL prefix falls from 40,155 to 10,516 bytes on the default install
  (EXPERIMENTS §31). The default install is unchanged. Tests: `tests/pipeline-smart.test.mjs`.

- **The delegation shape and the prefix (`specs/pipeline-cost-5.spec.md` REQ-2040 to REQ-2046; D164 to D170;
  EXPERIMENTS §29).** Read from the third bed's per-seat scan and the peer audit of 21 December. New free check
  `npx --no-install builder-pipeline run prefix-check [--tool claude-code] [--max-kb N] [--json]`: what a session
  loads before its first word, in four groups (`session`: the pointer block; `skill`: the pipeline skill;
  `references`: loaded on demand; `seats`: one agent file per seat), each file with its bytes and `~` tokens, and
  `PREFIX: <session + skill bytes> bytes (~<tokens> tokens)`; `--max-kb N` exits 1 over N kilobytes, no install exits 2.
  `unpack --lean`: the `pipeline` group with a pointer block of at most 12 lines in place of the full one; the lock
  records `install.lean`, `upgrade` repeats it, `--no-lean` returns to the full block, `--tools` beside it names the
  groups. Three `experimental-off` keys: `features.sessionBuilds` (the orchestrator builds SMALL and MEDIUM itself, a
  red test first, and dispatches no `module-builder` below ADDITIVE; the builder runs on FIX, ADDITIVE and FULL),
  `features.explorers` (up to `maxExplorers` read-only `module-explorer` seats on the low tier, one question each,
  before Phase 1 on ADDITIVE and FULL; the persona is in `agents/experimental/`) and `features.handbackGate`
  (`hooks/claude-code/handback-gate.cjs`, a `SubagentStop` hook that holds the builder's hand-back until it carries a
  test result line, the bite-check line and the `files changed:` line, with a reason naming the missing ones; copied,
  never armed). Tests: `tests/pipeline-cost-5.test.mjs`.

- **Usage windows for subscription accounts (`specs/accounts-usage-2.spec.md` REQ-2047 to REQ-2050; D171 to D174;
  EXPERIMENTS §30).** One `experimental-off` key, `features.usageWindows` (`resumeHoldMaxMinutes` 300). On:
  `accounts install` composes `hooks/claude-code/usage-snapshot.cjs` as a subscription Claude Code account's
  `statusLine`; the script reads the host's status-line JSON and writes the five-hour and seven-day windows (percent
  used, reset time; numbers only) to `<account dir>/usage.json`, beside and renamed, always exit 0. The readiness
  assessment reads the file as the `statusline` reader (the higher window is the percentage, its reset the `until`;
  the report shows both windows); `account-paths` gains `usageFile`. The capacity record gains `resumeAt`, the
  earliest time a held account comes back (a usage window's reset or a LIMIT or BUDGET hold's end), and the loop
  runner parks until it plus one interval, up to `resumeHoldMaxMinutes`, where it stopped at `holdMaxMinutes`. Off,
  nothing of it runs. Tests: `tests/accounts-usage-2.test.mjs`.

- **The third-01 keep, fix and cut list (`specs/pipeline-cost-4.spec.md` REQ-2033 to REQ-2039; D156 to D163; EXPERIMENTS
  §28).** Read from the third benchmark bed (250 cells; the kit with Sonnet seats solved 49 of 50 at 1.15 USD per run,
  the same cost as the bare agent and 1.5 times a plain CLAUDE.md). The foreground guard
  (`hooks/claude-code/foreground-guard.cjs`, still `experimental-off`) also matches `Task` and `Agent` and denies a
  seat dispatch with `run_in_background: true` under the same reading as a timer; the pipeline skill and the sizing
  reference say a seat is never dispatched in the background and a run never ends its turn while a seat runs (the one
  kit miss ended its turn waiting on a background builder). New free check `npx --no-install builder-pipeline run
  bite-check --since <base> [--command "<cmd> {files}"] [--json]`: every test file added or changed since the base runs
  at the base in a temporary worktree; one that passes there is `WEAK: <file> passes at <base>` (exit 1), else `BITE: n
  test file(s) fail at <base>` (exit 0); the command is `--command` or §16 `commands.affected`. The hand-back check runs
  it after every builder return on every track; the builder's finish contract carries the smallest-diff rule and a
  `files changed: n (unplanned: m)` line. Tests: `tests/pipeline-cost-4.test.mjs`.

### Fixed

- **The worker stubs write their echo record atomically (tests only).** `tests/fixtures/orch/stub-codex.cjs` and
  `stub-worker.cjs` write the record beside and rename it, and the Codex adapter test reads it only when it exists.
  Why: on the Windows runner the pass-timeout test (REQ-603, a 400 ms timeout) stopped the stub mid-write and the
  test read an empty file (`Unexpected end of JSON input`). No shipped file changes.

### Changed

- **fifth-01 read (EXPERIMENTS §31; D192 to D194).** `--smart` is not the default: E-smart 46 of 50 at 1.44 USD per
  run against the default install's 50 of 50 at 1.05 on the third bed; the orchestrator's tokens fell to a third but
  the builder ran in 47 of 50 cells. The flag stays a named experimental choice for one fix round. Docs only.
- **delegation-01 read (EXPERIMENTS §29; D195, D196).** `explorers` is dropped (80 runs on two beds, 0 dispatches;
  removal follows in a code PR); `sessionBuilds` and `handbackGate` stay experimental-off (E-plan against E on
  `ledger-api`: cost ratio 1.00, weak assertions 1.90 against 1.20, 30 of 30 both). Docs only.

- **fourth-01 read (EXPERIMENTS §28 and §29; D180 to D183).** The third bed's fourth batch (250 cells, 22 to 23 Dec,
  kit main d12f920) measured PR 50 and PR 51. §28 is `keep`: the defaults arm solved 49 of 50 at 1.05 USD per run
  (third-01: 1.15) with 1.74 weak assertions (2.82) and a patch ratio of 2.72 (4.1). §29 is `drop` for the lean install
  as the default (1.75 times the plain-file arm at 45 of 50; the flag stays) and `experimental-off` unchanged for
  `sessionBuilds`, `explorers` and `handbackGate`, which the bed's tasks gave almost no surface (0 explorer dispatches).
  `foregroundGuard` stays off (one timer call with the hook armed). The two specs carry the measured paragraphs; no
  behaviour changes.

- **The loop runner names two host stops (REQ-2046, D169).** A worker that Claude Code itself ended is no longer read
  as a verdict failure: a result or stderr text that says auto mode could not check an action is
  `STOPPED-UNCHECKED-ACTION` (Claude Code 2.1.337 exits 1 on it); one that says the session belongs to another account
  or API key is `STOPPED-ACCOUNT-SWITCH` (2.1.341). Each is the pass's `why`, counts no retry against the row, and
  ends the loop with the new stop reason `host-stop` for a person. `adapters/claude-code.md` says that an account's
  config dir carries its own settings and instructions, because `~/.claude` instructions do not load under
  `CLAUDE_CONFIG_DIR` since 2.1.347.

- **The capacity governor's docs say what it does (D174).** GUIDE and FEATURES said "it lowers only, never raises a
  cap"; since REQ-1506 a drop applies at once and a rise applies by one lane after `riseAfterTicks` ticks, and the loop
  runner holds between passes at 0 lanes. The text now says so. The governor still never stops a running lane and
  never signals a process.

- **Sonnet is the strong tier default for Claude Code (REQ-2038, D161).** `unpack` and `upgrade` write `model: sonnet`
  for both seat tiers when PIPELINE_PROFILE.md §16 declares no model and `--models` is not given; §16 and the flag win
  as before (REQ-2021). The install prints the defaults it took. Why: on the third bed Sonnet seats solved two cells
  more than Opus seats at half the cost, with fewer forbidden-file touches.
- **The utility skills install only with `--extras` (REQ-2037, D159).** `unpack` leaves `skills-extra/` and the
  personas it ships out unless `--extras` is given; `--no-extras` names the default and stays accepted; the lock
  keeps `install.noExtras`, so `upgrade` of an install that had the extras keeps them. The default Claude Code install
  falls from 658,161 to 512,698 bytes of instruction files (`tests/pipeline-cost-4.test.mjs` keeps it under 540,000).

### Deprecated

- **The Codex target (REQ-2039, D162).** `unpack --tool codex`, `upgrade` and `doctor --tool codex` print that `codex`
  is a legacy target, not supported for the build pipeline; the files install as before. On Codex the kit doubled the
  turns, quadrupled the tokens and added regressions with no accuracy gain (the kit-on-Codex benchmark). Removal is
  planned for the next major release. *Withdrawn 2026-12-28 (REQ-2074, D214): `codex` stays a native target; see
  [Unreleased].*

- **Seat model parity (`specs/pipeline-cost-3.spec.md` REQ-2021, REQ-2031 and REQ-2032; D150, D151; EXPERIMENTS §27).** The
  Claude Code install (`unpack`, `upgrade`) reads `models.strong` / `models.mid` from PIPELINE_PROFILE.md §16 for the
  agents' `model:` lines; `--models` on the command still wins, tier by tier; the lock records only the flag, never the
  profile. New free check `npx builder-pipeline run seat-models [--write] [--json]`: the installed agents' `model:` lines
  against §16, one `DRIFT:` line per agent (exit 1), `--write` rewrites them and the lock hashes. Named before step 0 in
  the run discipline beside `orchestrator-check`. Why: the benchmark's arm E declared Sonnet in §16 and every seat ran
  Opus, 76 to 83 percent of the kit's cost.
- **Escalation discipline (`specs/pipeline-cost-2.spec.md` REQ-2022 to REQ-2024 and REQ-2027; D146 to D149; EXPERIMENTS
  §26).** Four changes read from the hard benchmark (`hard-01`) and the first cost re-run (`g12-after-E`), measured
  before any is switched on. `features.foregroundGuard` (`experimental-off`, `openHours` 12):
  `hooks/claude-code/foreground-guard.cjs`, a `PreToolUse` hook on `ScheduleWakeup`, `CronCreate` and `Monitor`, denies
  the call while a pipeline run is open (any file in a run folder written in the last `openHours`; `scope: "project"`
  denies them whenever the key is on, D152) and names the foreground rule (REQ-2004); copied, never armed, and it passes
  without a trusted profile. The planner returns a `Track hint:` and never raises the track; `FULL` is entered from the
  brief's `Size hint:` or a new bounded context named in the brief. `track-check --shared <file,file>` names the shared
  catalogue files of profile §5: a listed file that only gained lines counts as a file, not as a module, the line ends
  with `; shared additions: <files>` and `--json` carries `sharedAdditions`. On `MEDIUM` the auditor is
  `invariant-auditor` unless the diff adds a public operation or query parameter, then `security-auditor`, and `--json`
  carries `auditor`. EXPERIMENTS §25 gets its after rows (g12-after-E: G1 2.85 to 1.44 USD per run, G2 not triggered,
  G3 42 of 45) and the decision that both keys stay `experimental-off`.
- **Pipeline cost (`specs/pipeline-cost.spec.md` REQ-2011 to REQ-2020; D142 to D145; EXPERIMENTS §25).** Three changes
  for the cost gaps the full benchmark found, each measured before it is switched on. `features.mediumTrack`
  (`experimental-off`, `maxFiles` 6): a `MEDIUM` track between `SMALL` and `ADDITIVE` for a one-module change of at most
  6 production source files with one addition (a migration, a table or a public operation): one `module-builder`
  dispatch, the orchestrator's typecheck and tiers, one auditor dispatch (`security-auditor` for a public operation,
  `invariant-auditor` for a migration, a table or a plain change), one re-dispatch at most, no board, no pack; a new
  dependency, permission key or protected path still escalates to `ADDITIVE`. The chain is
  `SOLO → SMALL → MEDIUM → FIX → ADDITIVE → FULL`. `features.soloTrack` (`experimental-off`, `maxFiles` 2): a `SOLO`
  path for a production-source change of at most 2 files with no new behaviour, made by the orchestrator with a red
  test first, no seat, the tiers run once; with the key off, rule 1 (a production-source diff never goes SOLO) and the
  one-seat rule stand. New `templates/module-report.md`, installed once as the project-owned
  `specs/module-report.template.md` by `unpack` and both fallback installers: it opens with the `Track:` and `Phases:`
  lines and the skill's Finish step fills it. `track-check` gains `--medium [N]` (a one-module diff past a SMALL limit
  with at most N files, no dependency change and at most one new migration prints `MEDIUM: … — <reading>`, exit 3) and
  `--solo [N]` (`SOLO: …`, exit 0); without the flags the output and exit codes are unchanged, and the script still reads
  no profile feature. FEATURES.md, the profile template, GUIDE and USAGE name both keys; the sizing reference holds the
  steps. Tests: `tests/pipeline-cost.test.mjs`. Source: EXPERIMENTS §25 (full-01: 16 of 75 kit runs escalated to
  `ADDITIVE` at 4.94 USD against 0.45 for `SMALL`; `SMALL` at 3 to 5 times a bare run on a one-line change; 3 of 75
  reports without a `Track:` line).
- **EXPERIMENTS §24 measured again and §25 opened (D140).** The full benchmark batch (`full-01`, 600 cells, ten arms,
  15 tasks, 5 seeds, Library `benchmark/full-01/`) keeps the SMALL limits and records the escalation-cost gap: 16 of 75
  kit runs escalated to ADDITIVE at ten times the cost of a SMALL run, with no gain in solved cells; the kit showed no
  accuracy advantage over a bare agent on this bed and cost 4.75 times a plain `CLAUDE.md` on trivial tasks. The
  proposed changes (a `MEDIUM` step, a `SOLO` path, the header in the report template) are written with their
  measurement and are not in this release.
- **Pipeline sizing (`specs/pipeline-sizing.spec.md` REQ-2001 to REQ-2010; D134 to D138).** The `build-module-pipeline`
  skill gets a `SMALL` track below `FIX`: a change of at most 4 production source files inside one module directory,
  with no new public operation, table, permission key, dependency or protected path, runs as one `module-builder`
  dispatch; the orchestrator itself runs `commands.typecheck` and the tiers, writes no board and no handoff pack, and
  the report names each skipped phase as `skipped (SMALL)`. A broken limit escalates to `ADDITIVE` from Phase 1 with the
  builder's diff as context; the chain is `SOLO → SMALL → FIX → ADDITIVE → FULL`, still one direction. Every seat runs in
  the foreground: the orchestrator never schedules a timer, a wake-up or a sleep to wait for a seat. A brief line
  `Human: none` (or a session nobody watches) makes the run unattended: human-only decisions are recorded under
  `Needs a human` with the assumption taken, the run ends with its verdict, and a recorded gate skip stays
  `CHANGES-REQUIRED`. Every report opens with `Track: <track> — <reason>` and a `Phases:` line. New free check
  `npx builder-pipeline run track-check --since <base> [--max-files 4] [--src <dirs>] [--json]` counts the production
  source files and modules changed since a base from git (tests, docs, boards, ledgers and lock files ignored; a new
  dependency or migration is a reason) and prints `SMALL: …` (exit 0) or one `ESCALATE: <reason>` line per broken
  limit (exit 1); exit 2 outside git or on a bad argument; no §16 key and no off state. The brief template carries
  `Human:` and `Size hint:` lines; the detail lives in `skills/references/sizing.md`. Measured next in EXPERIMENTS §24.
  Source: the kit benchmark pilot of 2026-11-18 (8 of 15 kit runs dispatched no seat, 2 ran 8 to 14 seats for a change
  of three files; cost per run 0.17 to 8.03 USD).
  Re-run on the same tasks with the change (EXPERIMENTS §24): 0.65 USD per run, no run waited for a person, 14 of 15
  solved; 9 of 15 reports carried the header, so the header rule and the one-seat rule sit in the run discipline now.

### Changed

- **Skill files reviewed with a static security scanner.** `skills/setup-builder.md`: the model discovery step now
  reads only the model keys of a harness config file and never reads, copies or prints credentials from it; the two
  human-confirm headings carry the text `(human confirms)` instead of an emoji sequence (its zero-width joiner trips
  hidden-text detectors). `skills-extra/graphify/SKILL.md`: two rules are restated in the positive form ("Warn the
  user before ..."; "Do not run commands"). The remaining findings were reviewed and accepted: `npx builder-pipeline`
  runs the installed, lock-pinned package (`builder-init` step 0 checks this with `--no-install`), and the graphify
  `rm -f` lines remove only its own temporary files under `graphify-out/`.
- **Package pinning (`specs/package-pinning.spec.md` REQ-2028 to REQ-2030; D155).** Every kit command in the shipped
  skills, agents, templates, adapters, hooks and docs now reads `npx --no-install builder-pipeline …` (305 lines), and
  `unpack` writes the same form when it rewrites a folder-layout command for a package install. The reason: the npm name
  `builder-pipeline` is not registered, and a bare `npx builder-pipeline` outside an installed project fetches a package
  of that name from the registry; `--no-install` runs the installed copy or stops. `builder-init` step 0 also stops when
  the lock file has no entry for the kit. The README gives the GitHub tag install only. The CLI's printed run hints keep
  the bare form for now (`DEF-PIN-1`).

### Added

- **`pin-check` and `features.pinCheck` (REQ-2030; default off).** `npx --no-install builder-pipeline run pin-check
  [--defaults] [--json]` reads the tracked files that match `files` (`.md`, `.mdc`, `.txt`, `.toml`, `.sh`, `.ps1` by
  default) and prints one UNPINNED line, with path and line, for each `npx builder-pipeline …` or `npm exec
  builder-pipeline …` that carries no `--no-install`, `--no` or version; exit 1 on a finding; `allow` suppresses by
  path. `hygiene --gate` reads UNPINNED into the delivery row, so the gate keeps its seven rows. `hygiene` runs it with
  the other checks when it is on.

## [2.1.0] — 2026-11-18

### Added

- **M22 evidence: EXPERIMENTS §23 carries the kit's `deadCode` measurement (`specs/repo-hygiene.spec.md` REQ-1825, D91).**
  `dead-code` over the kit at `dc0079e` with an empty bank: 73 ORPHAN findings, 73 false (every one a file loaded by a
  built path: the `cli.js` dispatch, the hook settings, `path.join` loads), 5 of 5 false after the entry globs the
  layout implies, zero true orphans, no STALE-TODO. The decision stays `not yet measured`: the keep rule needs two
  repositories, and spec amendment DL-4 replaces the polyglot test bed (Python; the reader is JavaScript-only) with a
  JavaScript project. `features` prints the §23 decision for `deadCode`.
- **M21 completion gate, part 2: the `hygiene` runner, `hygiene --gate` and the wiring (`specs/repo-hygiene.spec.md`
  REQ-1831 to REQ-1834, REQ-1836, REQ-1844 to REQ-1848; D87, D99, D100, D103).** `npx builder-pipeline run hygiene
  [--since <ref>] [--check <list>] [--json] [--apply]` runs every hygiene-class check whose §16 feature is on through
  its own script and prints one report (a check that is off prints its `not configured` line; `--since` narrows the
  file checks to the changed files and says which checks judge the whole tree; `--apply` reaches only the three
  sweeps; exit 3 when no check is on); the report goes to `.pipeline/hygiene/last.json`. `--gate [--since <base>]`
  prints the seven rows of the completion gate (file scope, ignore rules, secrets, staging, commit, delivery,
  separation) as PASS, FAIL or NOT CONFIGURED with the findings behind a FAIL; exit 1 on a FAIL row, 3 when no gate
  check is on, and NOT CONFIGURED is never a pass. `features.orchestrator.gates` now takes a list of commands; the
  entry `"hygiene-gate"` makes `orch merge` run the gate over the lane's diff in the integration worktree before the
  gates command, and a FAIL refuses the merge (exit 5, the rows on stderr, the lane FAILED and dequeued like gates
  red, the rows in its log); "not configured" is a note in the log and the gates command decides. `orch next` offers
  `SWEEP branches` / `SWEEP worktrees` after a merge when the sweep feature is on, dry run only. The progress report
  carries a HYGIENE section from the last record while a hygiene check is on. Prose: Phase 7 and the readiness
  checklist run the report and the gate (a FAIL row is one FIX row per gate, the module stays open; off is `hygiene:
  not configured`, never a pass); the four skills, the worker brief and the `repo-steward` persona carry the staging
  and commit rules in one block; `builder-init` Step 3b proposes the hygiene keys (`artifactCheck.allow` from the
  install list in `builder.lock.json`, the two checks on when the orchestrator or the pipeline is on) and writes none
  before the person confirms; GUIDE "Repo hygiene and the completion gate", USAGE "Completion gate", FEATURES rows.
  Spec amendment DL-3: a lane refused by the gate is FAILED like gates red, not held MERGING. Tests:
  `tests/hygiene.test.mjs`, rows in orch-merge, orch-state, report, profile, cli-commands and pack-prose.
- **M21 completion gate, part 1: `attribution-check` and `artifact-check` (`specs/repo-hygiene.spec.md` REQ-1841 to
  REQ-1843, D99 to D104).** Two opt-in §16 features, both `off` by default, both hard: a finding exits 1.
  `features.attributionCheck` (`target`, `patterns`, `authors`, `allow`): `npx builder-pipeline run attribution-check
  --since <ref>` reports TRAILER (a `Co-Authored-By` line naming an assistant, a session line, a `Generated with|by`
  footer, a robot-emoji footer), AUTHOR (an assistant author or committer identity) and BRANCH (the current branch, or
  a local branch not contained in the target, whose name carries an assistant or tool name) with the short SHA or the
  branch name and the kind, never the message text; it prints the amend or `git branch -m OLD feature/NEW` command
  and runs none, and a commit contained in the target is reported with "a history rewrite is a decision for a person".
  `features.artifactCheck` (`extra`, `allow`): `npx builder-pipeline run artifact-check [--since <ref> | --staged]`
  reports ASSISTANT-FILE, SCRATCH-FILE, ARCHIVE (the D103 separation catalogue), ASSISTANT-IGNORE (an assistant path
  in `.gitignore`) and AI-LABEL (a generated-content label line in a tracked text file), each with the `git rm
  --cached` or `.gitignore` line a person would apply; `--staged` reads the index, and `hooks/artifact-check-precommit.sh`
  runs it before a commit (copied by `unpack`, armed by `npx builder-pipeline git-hooks --artifact-check`; the two kit
  pre-commit hooks share one `pre-commit`, the second arm appends its call line; `doctor` prints the row; no unlock
  variable, `allow` is the only way past). With the feature
  off, `--defaults` runs the built-in lists and says so on the first line. New read-only persona `agents/repo-steward.md`
  (keep, fix or allow per soft finding; the separation and terminology judgements; never edits, never `--apply`).
  Tests: `tests/attribution-check.test.mjs`, `tests/artifact-check.test.mjs`, rows in profile, features and
  cli-commands. The runner, `hygiene --gate`, the hook arming in `git-hooks` and `doctor`, and the Phase 7, readiness,
  orchestrator and builder-init wiring follow in part 2 once the M19 and M20 checks are on main.
- **M18 git hygiene: `branch-sweep` and `run-sweep` (`specs/repo-hygiene.spec.md` REQ-1801 to REQ-1807, D86).** Two
  opt-in §16 features, both `off` by default. `features.branchSweep` (`target` required; `staleDays`, `keep`, `remote`
  `list`|`off`): `npx builder-pipeline run branch-sweep` gives every local branch one verdict — MERGED, STALE or KEEP
  with the reason, a branch an orchestrator lane holds in LAUNCHED or STALLED always KEEP — and with `--apply` writes
  `refs/builder/branches/<name>` at the tip before `git branch -d` (never `-D`); remote branches contained in the
  target are listed with the push command and the kit never pushes; `--apply` prunes only remote-tracking refs whose
  remote branch is gone. `features.runSweep` (`keepDays`, `roots`): `npx builder-pipeline run run-sweep` lists old run
  folders, worktree and upgrade backups and `PIPELINE_PROFILE.md.bak` with size and age, keeps a run with a live lane,
  and with `--apply` moves each SWEEP item by rename into `<logs>/trash/<date>/`; no recursive delete exists in either
  module (a test reads the sources). With the feature off, `branch-sweep --target <branch>` and `run-sweep --keep-days
  <n>` run with the defaults and say so on the first line. New tool group `hygiene` (`unpack --tools hygiene`); the
  shared `scripts/lib/worktree-sweep.cjs` moves to the core set. Tests: `tests/branch-sweep.test.mjs`,
  `tests/run-sweep.test.mjs`, rows in profile, features, cli-commands and unpack-groups.
- **Repo hygiene spec (`specs/repo-hygiene.spec.md`, REQ-1801 to REQ-1848; decisions D86 to D104).** The ratified spec
  for the 2.1.0 repo-hygiene modules M18 to M22: eight opt-in checks (`branch-sweep`, `run-sweep`, `ignore-check`,
  `size-check`, `secret-scan`, `deps-check`, `docs-check`, `dead-code`), the `hygiene` runner, two secret hooks, the
  `repo-steward` persona, the `hygiene` tool group and EXPERIMENTS §23. REQ-1841 to REQ-1848 (D99 to D104) add the
  completion gate: `attribution-check`, `artifact-check` with a `--staged` pre-commit mode, `hygiene --gate` with the
  seven gate rows, and Done waiting on it at Phase 7, in the readiness check and as an opt-in merge gate. Spec only;
  no shipped file changes. Check: `npx builder-pipeline run spec-check specs/repo-hygiene.spec.md --ratified`.
- **Spec for the 2.1.0 capacity and reporter agents (`specs/capacity-reporter.spec.md`; plan decisions D70 to
  D85).** REQ-1501 to REQ-1516 (M15 capacity governor: `features.capacity`, one more min() term in the lane-cap
  rule, lowers only), REQ-1601 to REQ-1618 (M16 progress reporter: `features.reporter`, channels stdout, file,
  webhook and command behind the outbound guard) and REQ-1701 to REQ-1704 (M17 evidence, docs, 2.1.0 release).
  Ratified under the owner's mandate; `npx builder-pipeline run spec-check capacity-reporter --ratified` passes. The spec
  does not ship in the package (`specs/` is on the skip list).
- **M15 capacity governor — `features.capacity`, default off (REQ-1501 to REQ-1516; D70 to D74, D83).**
  `scripts/capacity.mjs` (`--once | --watch`, a pid lease per orch root) and `scripts/lib/capacity.cjs` (pure
  `govern()` over the host readings, the accounts readiness record and the 429 record) write `<orch root>/capacity.json`.
  `orch next`, `gate-launch --resume` (now `orch-state resumeSlot`) and the loop runner apply the record as one more
  min() term in the lane cap: it lowers only, never above `maxLanes` or `BUILDER_ORCH_LANE_CAP`, never stops a lane;
  an unmeasured signal never binds (load on win32, disk when `statfs` fails); a drop applies at once and a rise by one
  lane after `riseAfterTicks` ticks; a record older than `ttlSeconds` is ignored and said. The loop runner holds at
  0 lanes (new stop reason `capacity`, one `capacity.hold` run-log row) and, while the feature is on, samples its
  worker's peak RSS (the pid's whole process tree from `ps -eo pid=,ppid=,rss=`, so a wrapper-launched lane counts
  the worker and not only the wrapper; unmeasured on win32) into the pass row as `passPeakRssMb` — the evidence for
  `perLaneMb`, which is a §16 project fact (null in the template). `orch status` prints one `capacity:` line;
  `doctor` adds one advisory row; `worker-runner` takes an `onSpawn` hook. New read-only persona
  `agents/capacity-steward.md` (tier mid) explains a bind; `skills/orchestrator.md` says when it is dispatched.
  Tests: `tests/capacity.test.mjs`, `tests/capacity-cli.test.mjs`, and new cases in profile, features, orch-state,
  orch-gaps, doctor and board-loop. Docs: FEATURES row, GUIDE § Capacity governor.
- **M17 evidence and docs for the two agents (REQ-1701 to REQ-1703; D83, D105, D106).** EXPERIMENTS §21 now holds
  the capacity governor's measurement from the loop runner's test project: 347 MB per lane (an 8-core, 15 GB Linux
  host; the single-process sample read the gateway wrapper at 44 MB and is kept as the before-evidence), the recorded
  tick log of one forced bind (62 ticks held, released) and the criterion with 0 false binds; the decision is keep.
  The template's §16 text explains `perLaneMb` with the same figure. EXPERIMENTS §22 adds the reporter's recorded run
  without a summary: 435 bytes per report, 150 per heartbeat, 34 of 48 ticks silent (71%). README gets one command
  row each for `run capacity` and `run report` and the advisory doctor rows below the per-tool matrix; `llms.txt` maps
  the capacity section and the two personas; the four adapter notes say how `capacity-steward` (read-only) and
  `progress-reporter` (`--experimental`) install. Tests: REQ-1701 to REQ-1703 cases in experiments and doctor.
- **Capacity hold row names the signal that held.** While rise damping keeps a record at 0 lanes, `govern()` carries
  `heldBinding` (the signal that caused the hold) beside `binding`, the record stores it and `laneCap()` returns it,
  so the loop runner's `capacity.hold` row, its stop detail and its hold lines say `memory` and not `rise-damping`.
- **Repository hygiene for this repository.** A generic `.gitignore` (dependencies, the kit's own run output, editor
  and OS files; no tool folders) and AGENTS.md rule 15 extended: stage by name, plain commit and PR text, branch names
  `feature/<topic>` with no assistant name, arm the commit-msg hook per clone, check `git status --ignored` before a
  push. Maintainer files only; nothing shipped changes.
- **`features.reporter` (REQ-1601 to REQ-1618; D75 to D79, D85), default off.** `npx builder-pipeline run report --once |
  --watch` (`scripts/report.mjs`, `scripts/lib/report.cjs`, `scripts/lib/report-rules.cjs`, `scripts/lib/notify.cjs`). One report per `intervalMinutes`
  from the kit's own records — every run's state and next actions, the events since the last report, the board counts,
  the capacity record, the readiness record, the 429 record, the cost window while `costAccounting` is on — in the fixed
  order RUNS AND LANES, SINCE LAST REPORT, NEEDS A PERSON, CAPACITY AND ACCOUNTS, COST, NEXT; a missing source prints its
  own line. Deterministic for the same inputs and clock (`tests/fixtures/report/golden.md`).
- **Only on change, with a heartbeat.** `digest()` hashes the state parts, never the time; an unchanged tick writes the
  file and sends nothing; every `heartbeatEvery`-th skipped tick sends one heartbeat line. The file channel writes a
  dated file, `latest.md` and `state.json` under `.pipeline/reports/` atomically; the first report says it is the first.
- **Channels.** `stdout`; `webhook` through `node:https` (plain http for loopback only, no redirect followed, 10 s
  timeout, host and status logged and never a body; the URL from `urlEnv` or a 0600 `urlFile`, never §16 — a literal
  `url` is refused without being echoed); Slack mrkdwn under `maxBytes` where a cut keeps NEEDS A PERSON and the run
  lines and ends with the report file; a generic JSON object `{ title, text, digest, at, runs }`; `command` with `{file}`
  filled, the text on stdin, the platform shell, the headless env allowlist and `timeoutMs`, a non-zero exit logged as
  `command exited N` without its output.
- **The guard in front of every payload (REQ-1607, REQ-1615).** A secret shape or an env value means NOT SENT, the log
  reads `report.refused` with the kind and the line, the file copy carries `[refused: <kind>]` in that line's place and
  the next header says the last send was refused.
- **Alerts, watcher, status.** `alertOn` (stall, failed, conflict, rate-limit, limit, run-complete) polls the events every
  `alertPollSeconds` and sends one line per event, once. `--watch` runs under a pid lease: a live lease makes a second
  watcher exit 0 naming the pid, a dead pid is taken over. A send failure never changes the exit code. `orch status`
  prints `reporter: last sent …`, `doctor` prints one advisory row, the orchestrator skill starts the watcher at run start.
- **`features.reporterSummary` (experimental-off) and `agents/experimental/progress-reporter.md`.** The persona writes
  `summary.md`; the report includes it under SUMMARY (model) only while the file is younger than one interval.
  EXPERIMENTS §22 states the measurement; §21 is a numbered placeholder for M15's capacity governor.
- Tests: `tests/report.test.mjs`, `tests/notify.test.mjs` (a loopback `node:http` server, a stub command),
  `tests/report-cli.test.mjs`; rows in `profile`, `features`, `doctor`, `orch-gaps`, `pack-prose` and `experiments`.
  Docs: FEATURES rows, GUIDE section, USAGE runbook, llms.txt.
- **Repo hygiene, code and docs (plan M20, `specs/repo-hygiene.spec.md` REQ-1821 to REQ-1825, D90 to D92).** Three
  opt-in checks in the kit's checker pattern, one §16 feature each, default off; a check that is off prints
  `<feature>: not configured` and exits 3, never a pass. `npx builder-pipeline run deps-check` runs the project's own
  package manager through `features.depsCheck.listCommand` and `auditCommand` and reads their JSON (`format: npm`) or
  counts their output lines by a pattern (`format: lines`): NO-LOCKFILE, LS-PROBLEM, AUDIT-<severity> (exit 1 at or
  above `maxSeverity`), UNUSED-DEP over `unused.roots`; a command that is absent or fails outside its documented exit
  codes is UNMEASURABLE. `npx builder-pipeline run docs-check` reads every Markdown file under `features.docsCheck.roots`:
  BROKEN-PATH (the instruction lint's resolver, now exported as `makeResolver` from `scripts/lib/instruction-lint.cjs`;
  the lint rule is unchanged), BROKEN-LINK, BROKEN-ANCHOR (GitHub slugs), UNKNOWN-SCRIPT; external URLs are never
  fetched. `npx builder-pipeline run dead-code` (`features.deadCode`, experimental-off, EXPERIMENTS §23): ORPHAN files on
  a ratchet bank (`baseline`, a new orphan is REFUSED with exit 1, a removed one shrinks the bank) and STALE-TODO
  markers older than `todoDays` by `git blame`, the author never printed. The three scripts and libs join the `hygiene`
  tool group (REQ-1839); `scripts/lib/instruction-lint.cjs` becomes core because the lint and `docs-check` share its
  resolver. EXPERIMENTS §23 states the deadCode measurement and keep rule before the code. Tests:
  `tests/deps-check.test.mjs`, `tests/docs-check.test.mjs`, `tests/dead-code.test.mjs`.
- **`features.ignoreCheck`, `features.sizeCheck`, `features.secretScan` (REQ-1811 to REQ-1817; D87 to D89, D96, D97),
  default off.** `npx builder-pipeline run ignore-check | size-check | secret-scan` (`scripts/*.mjs` over
  `scripts/lib/*.cjs`, with `scripts/lib/hygiene-cli.cjs` as the shared shell). Off prints `<feature>: not configured`
  and exits 3; `--defaults` runs the kit's defaults and says so on the first line.
- **ignore-check** (soft, exit 0): TRACKED-JUNK and UNIGNORED-JUNK from a built-in catalogue plus `extra`; `allow` by
  path; prints the `.gitignore` lines to add and never writes the file.
- **size-check** (hard, exit 1 on LARGE in the tree): sizes from the object store; an LFS pointer is never large; with
  `history` on, LARGE-HISTORY with the first commit that added the blob, reported, never failed.
- **secret-scan** (hard, exit 1): every tracked text file under `roots` with the outbound guard's shapes; every tracked
  `.env` file; a binary file and a file over 1 MB skipped and counted; with `history` on, the added lines of
  `target..HEAD` within `maxCommits`, each hit naming the commit and the kind and the sentence "Rotate the key. The
  history rewrite is a decision for a person." No finding ever prints the matched text.
- **`SHAPES` exported from `scripts/lib/outbound-guard.cjs`** and imported by the scan and the two hooks
  (REQ-1817); `tests/secret-scan.test.mjs` fails on a second copy.
- **`hooks/secret-scan-precommit.sh`** (REQ-1815): copied by `unpack`, never armed; `git-hooks --secret-scan` arms it as
  `pre-commit` (never over a hook already there) and fills `KIT_LIB`; the staged added lines are scanned through
  `scripts/lib/secret-scan.cjs` as data; no unlock variable, `allow` is the only exception. `doctor` prints the row
  (armed, missing, foreign) in text and in `--json` under a `git-hooks` section beside the commit-msg row.
- **`hooks/claude-code/secret-write-guard.cjs`** (REQ-1816): a PreToolUse hook over the content of Write and the new
  text of Edit and MultiEdit; a hit denies the write naming the kind; a path in `allow` passes; hook trust applies and
  an untrusted library makes it pass and say so. Settings block in `adapters/claude-code.md`; the scan lib is vendored
  for the package layout.
- Tool groups: the new scripts and libs are in the `hygiene` group (REQ-1839); the two libs the hooks load are in
  `HOOK_LOADS`. FEATURES rows, template §16 lines, hooks README rows.

## [2.0.0] — 2026-11-17

### Breaking

- **2.0.0: the `builder` bin is gone; the one command is `builder-pipeline` (strategy decision S3, spec
  `specs/toolkit-distribution.spec.md` DL-2, REQ-503).** `package.json` declares one bin, `builder-pipeline`, running
  `cli.js`. Every shipped line that tells a person or an agent what to type now says `npx builder-pipeline <cmd>` /
  `npx builder-pipeline run <name>`: the CLI usage text and messages, `scripts/lib/run-hint.cjs`, the hooks, skills,
  personas, adapters, templates, tooling, examples and every document. The folder layout (`node builder/cli.js`) and the
  file names `builder.lock.json`, `builder.config.json`, `builder.choices.json` and the `builder-init` skill are
  unchanged. *Migration for a 1.x project:* in your own scripts, CI and instruction files, change the command name
  after `npx` from `builder` to `builder-pipeline`; `upgrade` does not rewrite project-owned files, so the project
  makes this edit itself (README § Updating, GUIDE § "From 1.x: the command name", UNPACK § Upgrading). Tests: `tests/bin-rename.test.mjs`
  (one bin; no shipped file names the old form outside CHANGELOG history; this bullet), `tests/package.test.mjs`,
  `tests/toolkit-distribution.test.mjs` AC-503, and the prefix expectations in `tests/invocation.test.mjs`,
  `tests/kit-location.test.mjs`, `tests/run-from-package.test.mjs`, `tests/cli-commands.test.mjs` and the rest of the
  suite.

- **2.0.0: accounts replace seats (REQ-107; D22, D33).** The 1.0 keys `features.orchestrator.seats`, `limits`,
  `secondaryConfigDir` and `credit` are gone. `features.accounts` holds the registry instead: one entry per account
  with its worker, who pays, content class, roles, config dir, start command and budget. While the orchestrator is
  on, a profile that still carries the 1.0 keys is refused at load; while it is off, the loader prints one warning.
  Both name the fix: `npx builder-pipeline accounts migrate` rewrites the `pipeline-settings` block once (`primary` as the
  session account, `secondary` as a Claude Code account, `credit` as an `api-key` account), writes
  `PIPELINE_PROFILE.md.bak` first, changes nothing on a second run, and refuses while a run holds a LAUNCHED or
  STALLED lane. `npx builder-pipeline doctor` prints one advisory row `profile: legacy seats, run npx builder-pipeline accounts
  migrate` until the rewrite is done; its exit code is unchanged. GUIDE § Accounts carries the migration note. The
  version bump to 2.0.0 is in this release.

### Added — M8 family review and router hint (2.0.0 line)

- **`features.familyReview`, experimental-off (REQ-801, REQ-802; plan M8, D6, D14).** On, `orch split` gives every
  lane a second reader: the first registry account, in registry order, whose worker `family` differs from the
  writer's and whose `tier` is at or above the writer's (`scripts/lib/family-review.cjs`, pure). The writer is
  `--writer <account>`, else the first account that may hold a lane. The registry account gains an optional `tier`
  from the ordered list `free < mid < strong` (`accounts-registry.cjs` validates it; absent is unknown and never "at
  or above"). With no qualifying account the lane has no second reader and `lanes.json` and the log carry
  `familyReview: no second reader — no other-family account at or above tier <x>`. Off, nothing of it runs: the split
  output is byte-identical with the key absent. EXPERIMENTS.md §16 states the second reader, the measurement
  (accepted findings per auditor family, loop-backs, cost per task over three modules each way) and the keep rule;
  FEATURES.md and the profile template carry the row and the §16 line; the rulebook names the key.
- **`features.routerHint`, experimental-off (M8b, D15).** `scripts/lib/router-hint.cjs` (pure): for a lane, an
  account suggestion (the pays order, the content class against the project visibility), a risk flag (a refused
  content class, a Full lane) and whether a second opinion is advised (the §16 rule). Advisory only: it never changes
  a placement. A call that would send task text to an account whose data-recipient decision is not in the decision
  log is refused with `E_DATA_RECIPIENT` first; then `E_GUARD_OFF` without `features.outboundGuard`; then the guard
  itself (`E_OUTBOUND`). Off, `run()` returns the feature line and calls nothing.
- Tests: `tests/orch-plan.test.mjs` (REQ-801 identical output with the key absent and off; REQ-802 AC-802a the
  mid-tier other-family account and the strong writer, the positive case, the tier validation, `orch split` with the
  feature on and off), `tests/router-hint.test.mjs` (off runs nothing, the suggestion and risk flag, the second
  opinion, advisory only, the three refusal codes in order, the guard's verdict), `tests/features.test.mjs` (the two
  `experimental — not enabled` lines), `tests/experiments.test.mjs` (§16 states the measurement, one §16).
### Added

- **Install one tool group (`specs/toolkit-unpack-groups.spec.md`, REQ-801 to REQ-811).** `npx builder-pipeline unpack --tool
  <harness> --tools <group>[,<group>]` installs one part of the kit: `spec`, `audit`, `orchestrator`, `hooks`, `evals`
  or `pipeline`, plus the core set every install carries (the pointer block, the profile, the ledger seeds, `features`,
  `choices`, and each `scripts/lib` file that two or more groups need). `scripts/lib/tool-groups.cjs` places every
  installed file in exactly one group (`groupOf`, `select`, `parse`); the folder layout's `hooks` group also carries the
  scripts the hooks load. An unknown group is refused with the list of valid groups and nothing is written; no `--tools`
  or `--tools all` installs every group, byte for byte as before. `builder.lock.json` records `install.toolGroups`
  (absent = all), `upgrade` repeats it unless `--tools` is given again, a narrowing `upgrade --tools` reports each locked
  file outside the groups as `kept (outside the tool groups)` and removes it only with `--prune`, `verify` names the
  groups and prints `SKIP` for a check outside them, and `--dry-run` prints the count of files per group. Docs: UNPACK.md
  § "Install one tool group" (the group table), README § "One tool, without the pipeline", FEATURES.md row, llms.txt,
  the CLI usage text. Tests: `tests/toolkit-unpack-groups.test.mjs` (one test per acceptance criterion, including a
  guard that walks the real install list in both layouts and fails on any unmapped file).
- **Codex transcript cost reader (`specs/toolkit-cost-codex.spec.md`, REQ-601 to REQ-614).**
  `features.costAccounting.reader` accepts `"codex"` beside `"claude-code"`; any other value is a validation error
  that names both. `scripts/lib/codex-usage.cjs` reads the Codex CLI rollout files
  (`$CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl`, format verified from the `openai/codex` source and cited in the
  spec) in two layers: a record layer (`parseLine`, `records`) that types `session_meta`, `turn_context`,
  `token_count` (with `rate_limits` passed through raw) and `token_usage_record` lines and reports every other shape
  as `unrecognised` with its line number; and a cost layer (`sessionUsage`, `collect`) that sums the differences
  between cumulative `token_count` totals per model inside a window, and marks a session whose total decreases as
  unmeasurable. `cost-window` branches on the reader, takes `--transcripts <dir>`, lists unmeasurable files, and
  reports Codex models as unpriced (never `$0`) unless `--rates <file>` prices them; no OpenAI rates ship (the pricing
  page could not be cited with model names on the day, see the spec's decision log). `seat-peaks` and
  `orchestrator-check` print "unmeasurable" with the reader and a reason for `codex`. FEATURES.md, adapters/codex.md
  and USAGE.md say what is measured on Codex. Tests: `tests/toolkit-cost-codex.test.mjs` (one test per acceptance
  criterion) over `tests/fixtures/codex-sessions/`.

- **One tool, without the pipeline (`specs/toolkit-standalone.spec.md`, REQ-101 to REQ-405).** Each kit tool runs in a
  project that never adopted the pipeline. *Settings without a profile:* with no `PIPELINE_PROFILE.md`, the settings
  loader reads `builder.config.json` in the project root, or the file `BUILDER_CONFIG` names, as the bare JSON of §16,
  with the same validation; a profile beside a config file wins and the file is reported as ignored;
  `npx builder-pipeline run <script> --config <path>` sets `BUILDER_CONFIG`; `features` names the source in use.
  *Ledger gate paths:* `check-ledgers --boards <dir> --registry <file>`; a flag without its value is a usage error.
  *Board import (`scripts/board-import.mjs`):* a ralph `prd.json` or a Spec Kit `tasks.md` written as a build board
  with `## P0`, the progress markers, `## Inferred` and `## Unmapped`; stated values kept, inferred ones marked
  `⚠ CONFIRM`, a DONE whose source names no test keeps an empty evidence cell so `check-ledgers` reports it under LG-5;
  refuses an unknown format, a missing or invalid source, and an existing output without `--force`, writing nothing.
  *Spec checkers on named files:* `spec-check <file>.md` and `spec-trace-check <requirements> --tests <path>
  [--packs <path>]` run with the default settings while their feature is off and say so on the first line; a module
  key, or no named file, still prints `not configured`, so step 0.7 and the readiness gate are unchanged.
  README § "One tool, without the pipeline", FEATURES.md rows, llms.txt, and a no-profile paragraph in
  `skills/spec-author.md`. `specs/` is maintainer-only (package skip list). Tests: `tests/toolkit-standalone.test.mjs`
  (one test per acceptance criterion).
- **The hygiene checks without the pipeline (`specs/toolkit-hygiene-standalone.spec.md`, REQ-701 to REQ-711).**
  With its feature off, `instruction-lint <file>…` lints the named files with the default settings and no baseline
  (the ratchet is reported, not enforced); `instruction-budget <file>… [--max-lines <n>]` judges them against `n` or
  the default of 200 lines; `worktree-sweep --target <branch> [--idle-hours <n>]` judges every worktree against that
  branch with the default settings as a dry run, `--apply` removes, and no `holdCommand` ever runs from defaults. Each
  prints `<feature>: not configured — checking … with defaults` on its first line and keeps its normal exit codes. With
  no named file, with `--files` (the edit hook) or with no `--target`, each still prints `not configured` and exits 0,
  so the gates and the hook are unchanged. A flag without its value, an unknown flag, a named file that does not exist
  and a sweep outside a git repository exit 2 with a usage line. FEATURES.md rows, README § "One tool, without the
  pipeline", llms.txt, and a "Without a profile" paragraph in `skills-extra/status-and-next/SKILL.md` and
  `skills-extra/repo-audit/SKILL.md`. Tests: `tests/toolkit-hygiene-standalone.test.mjs` (one test per acceptance
  criterion; the spec's decisions are in its Decision log).

### Changed

- **Distribution (`specs/toolkit-distribution.spec.md`, REQ-501 to REQ-512; lane M13 of 2.0.0).** The kit is
  published under the MIT licence (`LICENSE`, `"license": "MIT"`, the file ships). The package is `builder-pipeline`
  (the registry name `builder` belongs to an unrelated package); the `builder` bin and the old `npx` prose went in the
  2.0.0 release-prep lane (spec DL-2; see Breaking). Every shipped document names
  the new package; the README, UNPACK.md, FEATURES.md and RELEASING.md give the registry form `npm i -D
  builder-pipeline` (the listing starts with 2.0.0) beside the git-tag form. The fixture installs in the suite moved to
  `node_modules/builder-pipeline` (spec DL-10). *README badges from source:* `scripts/readme-badges.cjs` computes each
  badge (phases from the phase table in `skills/build-module-pipeline.md`, personas from `agents/`, `--tool` targets
  from `cli.js`, the Node floor and zero dependencies from `package.json`, install `npm`); `check()` lists the badges
  that differ and `--write` rewrites the block; the README said 10 phases, it has 13 numbered rows. *Proof statement:*
  the README and GUIDE.md say what a reader can verify (built and used by its author on one production backend;
  published measurements start with 2.0.0) in place of "proven on … 15+ shipped modules". *Release routine:*
  RELEASING.md checks the badges in step 2 and publishes to the npm registry after the tag (`npm pack --dry-run`, `npm
  publish --access public`; the tag and the registry version match; the first registry release is 2.0.0). Tests:
  `tests/toolkit-distribution.test.mjs` (one test per acceptance criterion), `tests/package.test.mjs` (two bins).
### Added — M7 docs, doctor and changelog (2.0.0 line)

- **`doctor` accounts rows (REQ-701, REQ-107; D22, D37).** After the tool blocks, an `[accounts]` section with one
  advisory row per account in `features.accounts` and its readiness line (the built-in probes and the usage readers
  run, the same assessment `npx builder-pipeline accounts` prints), or one row `accounts: not configured`, or, while the
  profile still carries the 1.0 `seats` / `limits` / `secondaryConfigDir` / `credit` keys, exactly one row
  `profile: legacy seats, run npx builder-pipeline accounts migrate`. The rows are advisory: the exit code is unchanged.
  `--json` carries the same rows as a last element `{ "section": "accounts", "advisory": true, "rows": [...] }`.
  Tests: `tests/doctor.test.mjs` (two accounts with stub `claude` and `codex` executables on PATH, the legacy row,
  the not-configured row, the exit code).
- **Docs.** GUIDE's "Multi-account seats" section is now "Accounts": the registry, the `npx builder-pipeline accounts`
  report, the registry commands (`add`, `note`, `key`, `remove`, `list`, `migrate`), placement by rule, the policy
  gate and the `--settings` pin, the rulebook pointer (`skills/references/account-selection.md`), a "Migrating from
  1.0 seats" note and a "Looping a board" subsection (`boardLoop`, experimental-off, no measurements yet). FEATURES.md,
  README.md and llms.txt name the report, the registry commands, `migrate` and the doctor rows. The feature rows for
  `remoteLanes` (M12), `boardLoop` (M9) and `familyReview` (M8) are not added here: each of those changes adds its own
  FEATURES.md row with its loader key, and `tests/pack-prose.test.mjs` refuses a `features.<x>` the loader does not
  know. The `accounts add|note|key|remove|list` commands and the `npx builder-pipeline accounts` report land with M10; the
  docs name them ahead of that change. Tests: `tests/pack-prose.test.mjs`, `tests/invocation.test.mjs`,
  `tests/cli-commands.test.mjs` (the README command list), `tests/genericity.test.mjs`.

### Added — M5 delegation rulebook (2.0.0 line)

- **`skills/references/account-selection.md` — the rulebook for choosing an account (REQ-501; plan M5, D8, D29).**
  Kit-neutral, in Simplified Technical English: ready only and the `note` as a rule; the content class against the
  project's visibility; the role against the account's `roles` and the headless roles; the task-to-account table;
  parallel lanes spread over accounts; the soft limit, `NEEDS-IT-ONLY` and the needs-account mark; the pays order
  with `api-key` last and announced; `LIMIT`, `BUDGET`, `AUTH` holds with the one retry and never a retry loop;
  `OVERLOAD` in place; never a resume across accounts; a worker's answer is a draft; say which account did what;
  shadow mode; never a bypass flag or a worker without the repo hooks. It names only `features.<x>` keys the loader
  knows. `skills/orchestrator.md` §3 points at it.
- **The brief's `Account:` line (REQ-502).** `templates/orchestrator-worker-brief.md` carries
  `- Account: <account> (worker <worker>, pays <pays>)`; `scripts/lib/orch-plan.cjs` `renderBrief()` fills it from the
  placement with the lane facts (rows, files, worktree, branch, target, result) and leaves the judgement placeholders;
  `orch brief <run> <lane> [--write]` prints the skeleton or writes it once at the lane's brief path (never over an
  existing brief, exit 3).
- **The account side of a launch in the prose.** The playbook's P4 dispatch names the account each auditor runs on;
  `adapters/claude-code.md`, `adapters/codex.md` and `adapters/antigravity.md` each carry a "Worker recipe"
  subsection: how a lane on an account of that worker starts, its flags and environment, and what the kit cannot
  enforce there.
- Tests: `tests/account-selection.test.mjs` (the rulebook ships and is pointed at, its feature and registry keys,
  the instruction-lint rules over it, the vocabulary, the template line, the P4 sentence, the adapter recipes),
  `tests/orch-plan.test.mjs` (`renderBrief` and `orch brief`), `tests/pack-prose.test.mjs` (the features names).

### Added — M3 placement over accounts (2.0.0 line)
### Added — M14 evidence programme (2.0.0 line)

- **`npx builder-pipeline run experiments` (REQ-1401, REQ-1402, REQ-1405; D57).** `scripts/experiments.mjs` over
  `scripts/lib/experiments.cjs`: one line per EXPERIMENTS.md section with its flag, default state and decision; `--check`
  exits 1 on a section without a decision row or a keep without a number; `--matrix` prints the trial matrix (feature,
  section, test bed, command, keep rule, decision); `--record <n> --row "| … |"` appends one measurement row to a
  section's table, the recording path a scheduled run uses. `features` prints the decision beside every experimental or
  unmeasured flag.
- **EXPERIMENTS §19: the recorded runs.** Run 1 is the loop runner's dry run on the polyglot test bed (stub worker,
  3 passes, 0 of 6 rows, stop no-progress, cost unmeasured, fix-rate unmeasured); Run 1b is the same board with a model
  through the gateway lane (1/6 rows before the prompt named the Read tools, then 6/6 rows for $0.33 in 48 turns), with
  the files in the project Library and the rows in §17; Run 3 is the same board driven by `orch loop` through the
  accounts registry (1/6 rows, $0.63: the exact allow list denied the worker's `cd … &&` shell prefixes), with
  `loops.json` and the readiness record in the Library; Run 4 repeats it after D69 (5/6 rows, $0.37, stopped by the
  pass cap with one refused `cd ../..` command);
  Run 2 records how the 2.0.0 build itself ran (device and cloud lanes, not the orchestrator) and lists every module PR.
  Tests: `tests/experiments.test.mjs` (the parser, the check, the matrix, the record path, §19 and §20 shape, a check
  above 20% false positives must be off by default), `tests/release-check.test.mjs` (§19 names every module PR and the
  evidence files).

### Changed — M14 (REQ-1403)

- **`builderBatch` and `fixLane` ship off by default.** The §19 run did not measure them, so 2.0.0 sets both to `off`;
  set a feature to `unmeasured` to switch it on, and its report says the benefit is unmeasured. The template, FEATURES
  and EXPERIMENTS §6 and §7 say so.
- **`fix-rate` with no FIX row is unmeasured, never a pass.** It prints `fixLane: unmeasured — no FIX row in N board(s)`
  and exits 3 (the not-configured code); no `0.0%` is printed. Test: `tests/fix-rate.test.mjs`.

### Added — M4 content policy and settings scan (2.0.0 line)

- **Profile `visibility` (REQ-401, D23).** The pipeline-settings block gets a top-level `"visibility"`: `private`
  (the default) or `public`; the template §1 names it and §16 carries it. The loader refuses any other value.
- **`scripts/lib/account-policy.cjs` (REQ-401 to REQ-404, D5, D40).** A pure `check(account, project, claimedFiles,
  decisions, settingsFiles)` that returns ordered faults: `E_CONTENT_PUBLIC` (a `public` or `scratch` account on a
  private project), `E_PATH_ROOTS` (a claimed file outside the account's path roots, or a worker with no deny-rule
  adapter — the path is named, never its content), `E_DATA_RECIPIENT` (a free or gateway account, or one with a
  `baseUrl`, with no decision-log row that names it or its host — the refusal names the entry it expects) and
  `E_SETTINGS` (the project's and the worktree's `.claude/settings.json` and `settings.local.json` and the account's
  own settings carry `apiKeyHelper`, `env.ANTHROPIC_*`, `env.CLAUDE_CODE_*`, a proxy or CA variable, or a hook not
  recorded in `builder.lock.json` — the key and the file are named, never a value). `denyPathsFor()` lists the
  deny rules a path-root account needs. Tests: `tests/account-policy.test.mjs`.
- **gate-launch runs the policy gate (REQ-401 to REQ-404, REQ-703, D37).** With a registry account on the lane
  (the 1.0 secondary seat through `legacyView()`), `orch gate-launch` first runs the pre-launch checks (the session
  account, a worker with no launcher, a missing account dir — each prints one `CHECK <name>:` line and exits 3), then
  the policy check over the lane's owned and hot files, the decision log and the settings files, and refuses with
  exit 3 and the fault list (a `launch.refused` event carries the codes, never a value). A passing launch writes the
  account's `--settings` pin into `<run>/pins/<lane>.settings.json` at 0600 — the account's env block, its config
  dir, its baseUrl and the deny rules of a path-root account — and the launch command carries it (`{settings}` in
  `launchCommand`, or `--settings "<file>"` appended). No registry account: the 1.0 launch, unchanged.
- **Lane worktree hygiene (REQ-402, REQ-405, D50).** `orch worktree <run> <lane>` — and `gate-launch` when the
  worktree is absent — creates the lane worktree on a fresh branch named from the lane id, never on a branch another
  worktree holds (`git worktree list --porcelain` is read first), copies the files `features.accounts.worktree.include`
  lists (a copy, never a link) and, for a path-root account, checks out only the roots (`git sparse-checkout
  --no-cone`); an existing worktree that is not sparse on the roots, or a worker without a deny-rule adapter, is
  refused naming the path. `npx builder-pipeline run worktree-sweep --keep <lane,...>` leaves the named worktrees in place and
  reports each as `kept (--keep <lane>)`. GUIDE says what a worktree does not do: it does not sandbox processes and
  it does not prevent merge conflicts. Tests: `tests/orch-preflight.test.mjs`, `tests/orch-worker-claude-code.test.mjs`,
  `tests/worktree-sweep.test.mjs`, `tests/pack-prose.test.mjs`.
- **Outbound guard: gateway token shape.** `PATTERNS` gains `gateway token` (a prefixed gateway key or a long bearer
  token); the profile's secret-shape refusal (REQ-105) and every redaction use it.

### Added — M2a readiness assessment (2.0.0 line)

- **`scripts/lib/accounts.cjs`: a pure readiness assessment (REQ-201, REQ-202, REQ-206, REQ-207, REQ-209, REQ-211,
  REQ-212; plan decisions D3, D46, D51).** `assess(account, probes, usage, now)` gives one verdict per account: name,
  state (`ready`, `not ready` with a reason, or `unmeasured`), note, roles, version, budget with its `used` reading,
  and `until` for an AUTH reason. A credential that expires inside `authMinMinutes` (default 120) or has expired reads
  `not ready (AUTH until <time>, run claude auth login)`; no expiry leaves the state unchanged. An account with
  `smokeCommand` whose last pass is older than `smokeMaxAgeHours` reads `ready (read-only: smoke stale)`. A key
  account whose spend nobody can read reads `ready (balance unmeasured)` and `assessAll(settings, readings, now)`
  sorts it last, ready accounts first. Every string the assessment carries passes the outbound guard's secret shapes
  and a match becomes `<redacted: <kind>>`, never the text.
- **Usage sources (REQ-203, REQ-210, REQ-212).** Each reading carries `source` (`measured`, `estimate`,
  `unmeasured`) and `at`; measured beats estimate; `renderLine` prints `42 % (measured 09:14)`, `~40 % (estimate
  09:30)`, `unpriced (estimate …)` for a model with no pinned rate, and `unmeasured` for no reading, never `0 %`.
  Readers: `usageCommand` text (`$X of $Y`), the gateway snapshot JSON (`spend`, `maxBudget`, `budgetResetAt`), and
  the Codex session `rate_limits` (`scripts/lib/codex-ratelimits.cjs`: the last `token_count` record of the newest
  rollout under `<CODEX_HOME>/sessions/**`; the window closest to its limit binds). A Claude plan account has no
  reader and stays unmeasured.
- **Built-in probes (`scripts/lib/account-probes.cjs`, REQ-208, REQ-211, REQ-202).** Claude Code: `claude auth
  status` JSON (`authMethod`, `configDirectory`; exit 1 = signed out) or the account's key file plus `apiKeyHelper` in
  its settings.json (the key file is tested for presence only). Codex: `codex login status` read from stderr and the
  exit code (ChatGPT login, API key, not logged in; no plan tier), with the expiry read from `auth.json`. Probes run
  with `spawnSync` under a timeout in an allowlisted env (`PATH`, `HOME`, locale, plus `CLAUDE_CONFIG_DIR` or
  `CODEX_HOME` = the account's config dir; never the parent's `ANTHROPIC_*`, `OPENAI_*`, `CLAUDE*` or `CODEX*`).
  `collect(account, paths, io)` gathers the probe, the smoke record, `versionCommand` and every usage reader for
  `assess`. The `PROBES` map is keyed by worker; Antigravity and gateway probes (M2b) are its named extension points.
  Tests: `tests/accounts.test.mjs`, `tests/accounts-probes.test.mjs` (stub executables in a temp dir, no real
  harness runs), `tests/codex-ratelimits.test.mjs`.
### Added — M4 content policy and settings scan (2.0.0 line)

- **Profile `visibility` (REQ-401, D23).** The pipeline-settings block gets a top-level `"visibility"`: `private`
  (the default) or `public`; the template §1 names it and §16 carries it. The loader refuses any other value.
- **`scripts/lib/account-policy.cjs` (REQ-401 to REQ-404, D5, D40).** A pure `check(account, project, claimedFiles,
  decisions, settingsFiles)` that returns ordered faults: `E_CONTENT_PUBLIC` (a `public` or `scratch` account on a
  private project), `E_PATH_ROOTS` (a claimed file outside the account's path roots, or a worker with no deny-rule
  adapter — the path is named, never its content), `E_DATA_RECIPIENT` (a free or gateway account, or one with a
  `baseUrl`, with no decision-log row that names it or its host — the refusal names the entry it expects) and
  `E_SETTINGS` (the project's and the worktree's `.claude/settings.json` and `settings.local.json` and the account's
  own settings carry `apiKeyHelper`, `env.ANTHROPIC_*`, `env.CLAUDE_CODE_*`, a proxy or CA variable, or a hook not
  recorded in `builder.lock.json` — the key and the file are named, never a value). `denyPathsFor()` lists the
  deny rules a path-root account needs. Tests: `tests/account-policy.test.mjs`.
- **gate-launch runs the policy gate (REQ-401 to REQ-404, REQ-703, D37).** With a registry account on the lane
  (the 1.0 secondary seat through `legacyView()`), `orch gate-launch` first runs the pre-launch checks (the session
  account, a worker with no launcher, a missing account dir — each prints one `CHECK <name>:` line and exits 3), then
  the policy check over the lane's owned and hot files, the decision log and the settings files, and refuses with
  exit 3 and the fault list (a `launch.refused` event carries the codes, never a value). A passing launch writes the
  account's `--settings` pin into `<run>/pins/<lane>.settings.json` at 0600 — the account's env block, its config
  dir, its baseUrl and the deny rules of a path-root account — and the launch command carries it (`{settings}` in
  `launchCommand`, or `--settings "<file>"` appended). No registry account: the 1.0 launch, unchanged.
- **Lane worktree hygiene (REQ-402, REQ-405, D50).** `orch worktree <run> <lane>` — and `gate-launch` when the
  worktree is absent — creates the lane worktree on a fresh branch named from the lane id, never on a branch another
  worktree holds (`git worktree list --porcelain` is read first), copies the files `features.accounts.worktree.include`
  lists (a copy, never a link) and, for a path-root account, checks out only the roots (`git sparse-checkout
  --no-cone`); an existing worktree that is not sparse on the roots, or a worker without a deny-rule adapter, is
  refused naming the path. `npx builder-pipeline run worktree-sweep --keep <lane,...>` leaves the named worktrees in place and
  reports each as `kept (--keep <lane>)`. GUIDE says what a worktree does not do: it does not sandbox processes and
  it does not prevent merge conflicts. Tests: `tests/orch-preflight.test.mjs`, `tests/orch-worker-claude-code.test.mjs`,
  `tests/worktree-sweep.test.mjs`, `tests/pack-prose.test.mjs`.
- **Outbound guard: gateway token shape.** `PATTERNS` gains `gateway token` (a prefixed gateway key or a long bearer
  token); the profile's secret-shape refusal (REQ-105) and every redaction use it.
### Added — M2b accounts report and foreign probes (2.0.0 line)

- **`npx builder-pipeline accounts [--json]` — the readiness report (REQ-204, REQ-205; D7, D25).** With no subcommand the
  command runs every account's probes and readers and prints one block per account in the shape of `gh auth status`:
  the name, worker and way of paying; the state line from the assessment (`ready`, `ready (read-only: smoke stale)`,
  `not ready (<reason>, run <sign-in>)`, `unmeasured (<reason>)`); content, roles, usage with its source, time and
  reader, version, key present or absent (the file and its mode, never the value), lease state, `until` for an AUTH
  reason, the note and the readers' notes. Blocks follow `assessAll`'s order (ready first, not ready last). The exit
  code is 1 when any account is not ready or unmeasured, 0 with `--json` (the assessment objects plus `content`, `key`,
  `lease`, `notes`). With `features.accounts` off, no profile or no account it prints `accounts: not configured` and
  exits 0, never a pass. It reads nothing of `features.orchestrator`, so it works with the orchestrator off. `list`
  stays the registry view and runs no probe.
- **Antigravity and gateway probes (`scripts/lib/account-probes.cjs`, REQ-208; D53).** Worker `antigravity` joins the
  registry (`WORKERS`): no key mode (`pays: api-key` is refused), never a 1.0 seat (D26). Its probe runs the models
  listing (`agy models`, the one `ANTIGRAVITY_BIN` constant, or the account's `readyCommand`) under the timeout: exit 0
  with a model listed is ready, the words "sign in" in the output are not ready with a reason that names the sign-in,
  a timeout or a missing binary is unmeasured. A gateway account (`pays: gateway`, any worker) is ready when its
  wrapper (`bin/<name>` or `bin/<name>.ps1`) exists, carries no `CLOSED_MARKER` line (`# builder-pipeline: closed`,
  the refusal wrapper M11 writes) and its gateway key is present (the key file, or `auth.json` for Codex) — presence
  only, never read.
- **Snapshot reader (REQ-203 remainder).** `collect()` reads `budget.file` (absolute, or relative to the accounts
  home) through `parseGatewaySnapshot`, `budget.key` selecting `keys.<key>`, as a measured reading dated by the file's
  mtime; a missing or unreadable file, or a key with no spend, gives no reading and one note in `collect().notes`,
  never a throw.
- **Tests.** `accounts-report` (cli.js in a temp project with `BUILDER_ACCOUNTS_HOME` inside it and stubs as the whole
  PATH: not configured exit 0, orchestrator off, a not-ready account exit 1, `--json` exit 0 with the shape, no key or
  env value in the output, `list` runs no probe), `accounts-probes` (Antigravity ready / sign in / timeout / missing /
  `readyCommand`; gateway wrapper, closed marker, key presence, ps1 and Codex branches; the snapshot wiring), and the
  registry rule in `orch-state`. Usage text and the README command row name the report.
### Added — M11 wrappers, gateway and free accounts

- **`npx builder-pipeline accounts install` (REQ-1101, REQ-1103, REQ-1109; D41, D52).** One wrapper pair (sh and ps1) per
  `claude-code` or `codex` account under the accounts home, from `templates/account-wrapper.sh` and `.ps1`
  (`scripts/lib/account-wrappers.cjs`). A wrapper unsets the denylist, checks the sandbox-runtime settings, sets
  `CLAUDE_CONFIG_DIR` or `CODEX_HOME` and starts the tool; it never exports `ANTHROPIC_AUTH_TOKEN` or
  `ANTHROPIC_API_KEY`. A gateway or api-key Claude account gets `apiKeyHelper` in its composed `settings.json`; a
  gateway Claude account also gets the base URL, model aliases through `ANTHROPIC_DEFAULT_*_MODEL` and `modelOverrides`;
  a subscription account never a base URL. A gateway Codex account gets `config.toml` with
  `model_providers.gateway.env_key = "BUILDER_GATEWAY_KEY"`, the one variable its wrapper exports. The free lane's
  combo is resolved at write time from the gateway policy: a closed lane gets a refusal wrapper that only explains why
  (marker line `# builder-pipeline: closed`), an unreadable policy leaves a working wrapper alone. Each Claude Code
  account gets `srt-settings.json` (`denyRead` of every other account dir and the user's `~/.claude` and `~/.codex`,
  `allowWrite` of the lane worktree, the key masked and injected toward the API host only); `scripts/lib/srt-check.cjs`
  refuses the launch naming the file when it is invalid. The Antigravity wrapper drops `SSH_*` only while a session bus
  is reachable (REQ-1106).
- **`accounts.lock.json` (REQ-1102; D19, D38).** `scripts/lib/accounts-lock.cjs` records every written file with its
  sha256 under the accounts home, keeps and names a file changed since the kit wrote it, backs it up under
  `backups/<stamp>/` before `--force` replaces it, and never writes outside kit-created folders. The free-model MCP
  registration is printed, never written.
- **`accounts policy show | dry-run | apply` and `accounts usage-snapshot` (REQ-1104, REQ-1105; D8, D43).**
  `scripts/lib/gateway-policy.cjs` over `scripts/lib/gateways/` (OmniRoute pinned at 3.8 with a golden request plan,
  `tests/fixtures/gateway/omniroute-3.8/`; Bifrost declared, refused until pinned). Idempotent; the token from a 0600
  file owned by the user; Node fetch with `redirect: 'error'`; plain http to loopback only; errors reduced to method,
  path and status; an applied marker with the policy sha256 and the gateway version. An unknown gateway is refused with
  the known list; a policy naming a subscription provider is refused. The usage snapshot writes `keys.<name>: { spend,
  maxBudget, budgetResetAt }` as the assessment reads it, never a token or a key.
- **Free-model MCP server (REQ-1107; D15, D43), `features.freeModelMcp` experimental-off.**
  `tooling/experimental/free-model-mcp.cjs`: stdio JSON-RPC on the 2026-07-28 protocol (`server/discover`, per-request
  `_meta` echoed, `resultType`) with the legacy `initialize` fallback, Node built-ins only, one tool, one fixed route,
  loopback only, no redirects, the key read at call time and replaced in error text, per-account `promptMaxBytes`, the
  outbound guard over the prompt and the system text (a secret shape refuses the call naming the kind).
- **`builder verify` policy drift row (REQ-1108).** An advisory row names the drifted policy keys and the apply
  command, read from the applied marker; nothing is written and the exit code is unchanged.
- GUIDE: "Accounts and wrappers". FEATURES: the wrappers row and the `freeModelMcp` experimental row. Tests:
  `tests/accounts-install.test.mjs`, `tests/gateway-policy.test.mjs` (stub management API on loopback),
  `tests/free-model-mcp.test.mjs` (both client generations, stub gateway on loopback).

### Added — M9 board loop (experimental-off)

- **`features.boardLoop` (REQ-901 to REQ-915; D17, D44, D48, D52), `experimental-off`.** A loop runner above a task
  board: `npx builder-pipeline run board-loop <account> <board.md>` and `orch loop <board.md>` share one runner
  (`scripts/lib/board-loop.cjs`). While on, the profile carries `promptFile`, `gate`, `maxPasses` (required),
  `passTimeoutMinutes` 60, `maxTurnsPerPass` 20, `stallMinutes` 5, `maxRetriesPerRow` 2, `maxConsecutiveFailures` 3 and
  `maxConsecutiveNoProgress` 3; off, the command prints the not-configured line and exits 0.
- **A pass.** A fresh worker session from the same prompt file (`templates/loop-prompt.md` installs as `LOOP_PROMPT.md`)
  through the M6 runner and the Claude Code adapter in account mode; the runner, not the worker, picks the first open,
  not blocked row and flips it. The pass ends on the gate exit code and the structured verdict together (PASS with gate
  exit 1 is a failed pass). The gate output, capped at `bashCap.limitBytes`, and a one-line progress note feed the next
  pass; the board, the progress log and git are the only memory. A passing pass is one commit with the trailers
  `Builder-Account:` and `Builder-Requirement:` and no other kit trailer; a failing pass leaves no commit, is pinned to a
  snapshot ref and the tree is restored and cleaned.
- **The gate command in two normalised forms (D69).** `hooks/claude-code/lane-shell-allow.cjs`, a `PreToolUse` hook the
  loop's `--settings` pin carries, accepts the gate command with a `cd <own worktree> &&` prefix (no `..`, no other
  directory, no second command) or one `| head -n N` / `| tail -n N`, and answers nothing for anything else, so the exact
  allow list keeps denying it. Measured runs lost four of five passes to those two shell habits before this.
- **Caps and stops.** The gate script, the test roots, the prompt file and the harness configuration are denied; a
  write there, or a board edit outside the chosen row, is FAILED-SCOPE and stops the loop. A row failing
  `maxRetriesPerRow` times is marked BLOCKED on the board and the loop moves on. Stops come from a closed set
  (`all-pass`, `max-passes`, `not-ready`, `no-progress`, `consecutive-failures`, `rows-blocked`, `scope`, `stall`),
  written to the summary line, the run log (`.pipeline/loop/<board>.jsonl`: pass, row, rows passing, retries, gate
  digest, turns, cost or unmeasured, stop reason) and the state; the loop never pushes and exits 10 with rows open.
  `--more-passes N` raises the cap once per run and is logged. A bypass flag in the prompt file, the account command or
  the gate refuses the loop naming the flag.
- **`orch loop`.** Places the loop through `scripts/lib/orch-loop.cjs` `placeLoop(settings, board, io)` — today the first
  account whose readiness assessment reads ready; M3 replaces the body — records the job in `<orch root>/loops.json`
  (kind loop, account, cap, passes, stop reason) and `orch status` prints it; a not-ready account is refused before any
  pass. `--record-experiment <EXPERIMENTS.md>` appends one dated row to §17 and leaves the flag alone (REQ-909).
- Tests: `tests/board-loop.test.mjs` (a stub worker with scripted passes, a stub gate, a scratch repo) and
  `tests/orch-loop.test.mjs` (a stub `claude` for the probes). FEATURES row; template §16 line.

### Added — M10 accounts command (2.0.0 line)

- **`npx builder-pipeline accounts add | note | key | key --remove | remove | list` (REQ-108, REQ-1001 to REQ-1007; D2, D9, D19,
  D20, D42).** `add <name> --worker <w> --pays <p> [--content …] [--roles …] [--family …] [--note …] [--config-dir …]
  [--command …] [--base-url …] [--budget-hard N --budget-kind percent|usd]` validates through the registry, writes the
  account into the §16 settings block only (every byte outside stays; temp + rename), turns `features.accounts` on and
  makes the account folder (0700; on Windows an owner-only ACL through `icacls`, else "mode unverified"). Refusals
  carry a named code: `E_ACCOUNT_NAME`, `E_ACCOUNT_EXISTS`, `E_PAYS_TWICE`, `E_BASEURL_SUB`, `E_ACCOUNT_UNKNOWN`,
  `E_LEASE_HELD`. `note` replaces the note. `remove` deletes the wrappers, the key file and the §16 entry and keeps the
  folder.
- **Key entry and storage (`scripts/lib/account-secrets.cjs`, `scripts/account-key.cjs`).** `key <name>` reads the
  key with echo off in raw mode and restores the terminal on Ctrl-C; off a TTY it reads to end of input and says echo
  may be visible; printable ASCII only; no argv or environment form. A Claude Code account's key goes to the account's
  key file only (O_CREAT|O_EXCL|O_NOFOLLOW, 0600 in a 0700 dir; rotation by temp + rename after an lstat check that
  refuses a symlink) and `apiKeyHelper` in the account's settings.json points at the kit helper `account-key read
  <name>`, which prints the file and refuses a mode wider than 0600. A Codex account is signed in through `codex login
  --with-api-key` with `CODEX_HOME` set to the account dir and `cli_auth_credentials_store = "file"`; the kit never
  writes the key and reports the mode of `auth.json`. `key --remove` deletes the key file and the helper setting only
  (Codex: `codex logout`). No confirmation line carries any part of the value.
- **Leases (`scripts/lib/account-lease.cjs`).** `acquire`, `release`, `read`, `state`, `isLive` over
  `accounts/<name>/lease.json` (`{ pid, startedAt, lane }`). `remove` and `migrate` refuse under a live lease and name
  the pid; a lease whose process is gone is reported as stale, cleared, and the command proceeds.
- **`list [--json]`.** One line per account: worker, pays, content, roles, key present or absent (never the value),
  lease state, key file mode; a POSIX key file wider than 0600 reads `not ready (key file mode 0644)`; on Windows the
  mode check is skipped and the ACL is reported or "mode unverified".
- **Tests.** `accounts-cli` (every subcommand through cli.js with `BUILDER_ACCOUNTS_HOME` inside the temp project and a
  stub `codex` on PATH; the key file is never in `builder.lock.json` or an upgrade backup), `account-secrets` (flags,
  symlink refusal, modes, the Windows branch through an injected platform, the Codex stub), `account-lease`, and
  `secret-shapes` (REQ-1007: the shipped files, `tests/fixtures`, a temp HOME and the captured stdio of a real run
  hold no key shape; fakes are built at runtime). On Windows the codex binary is resolved on PATH (PATHEXT) and run
  through the shell, and the tests assert the documented Windows behaviour (mode check skipped) instead of POSIX modes. The Antigravity adapter note says `accounts key` refuses an
  Antigravity account. Usage text and the README command row cover the new subcommands.
### Added — M12 remote lanes (experimental-off)

- **`features.remoteLanes` (REQ-1201 to REQ-1211, D58), `experimental-off`.** A lane runs on another machine over plain
  ssh; git through a shared origin is the only data path. `scripts/lib/orch-remote.cjs` and `orch remote
  add | preflight | place | launch | poll | cancel`. A machine is a row in `state.json` (`host`, `user`, `remoteRoot`,
  `status`, `lastSeen`, the preflight result); a lane may carry `machine`. With the flag off, a plan machine prints
  `remoteLanes: not configured` and the lane stays local; with it on, an unknown machine is refused naming the row.
- **Transport and preflight.** `ssh -T -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 user@host
  <cmd>`, Node built-ins only. Exit 255 is the event `remote_unknown`, never a lane verdict; exit 1 is the remote
  command's. One preflight per machine runs `claude auth status`, `claude --version`, `git --version` and tests
  `remoteRoot/.git`; a failing check names itself, a missing login is `machine_unauthenticated`, and a `remoteRoot` on a
  mount path is refused before any call. The kit never mounts, copies or syncs a worktree (GUIDE carries Git's own
  warning against sharing a working tree across systems).
- **Launch, poll, collect.** One ssh call starts a lane: `git fetch origin`, `git worktree add` on a fresh lane branch
  from the origin base, the `--settings` pin written into the worktree and every hook it names checked (a missing hook
  refuses the launch and the event names it), then `setsid nohup claude -p … --output-format json > .lane/out.json` with
  the pid in `.lane/pid` and `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`; the exit tail commits, pushes the lane branch,
  writes `.lane/head` and removes the pin. Polls check the pid and the mtimes of `.lane/out.json` and `.lane/err.log`;
  `lane.heartbeat` is the orchestrator's clock, remote times are stored as `remoteTs` and never order anything; a stall
  judged on remote mtimes is `FAILED-STALL`; cancel kills the remote process group and the lane stays cancelling until a
  poll confirms exit. On exit the orchestrator fetches the lane branch, judges the REQ-604 verdict against the fetched
  tip (`FAILED-STALE-VERDICT` on another head) and queues a PASS lane for the existing merge path. Every `.lane/err.log`
  line passes the outbound guard before it enters `events.jsonl`; no credential, `.env` or ssh key ever goes to the
  remote. `features` prints `remoteLanes: experimental-off` and names EXPERIMENTS §18.
- Tests: `tests/orch-remote.test.mjs` on a stub `ssh` (`tests/fixtures/orch/stub-ssh.cjs`) that records argv and plays
  scripted exits (255, 1, live pid, stale mtimes, a pushed branch with a matching or another head, a secret-shaped
  err.log line). The M9 loop runner's dispatch point is a TODO in the module header.

### Added — M6 worker adapters (2.0.0 line)

- **Allowlisted child env (REQ-601, D42).** `scripts/lib/worker-env.cjs` builds a headless worker's env from `PATH`,
  `HOME`, `LANG`, `TERM`, `TMPDIR` and the account's own block, and sets `CLAUDE_CONFIG_DIR` or `CODEX_HOME`. It never
  inherits `ANTHROPIC_*` (`ANTHROPIC_BASE_URL` included), `CLAUDE*`, `OPENAI_*`, `CODEX_*`, `GEMINI_*`, `NODE_OPTIONS`,
  `NODE_EXTRA_CA_CERTS`, `SSL_CERT_*`, `*_PROXY`, `LD_PRELOAD` or `XDG_CONFIG_HOME`, and it refuses a key variable in
  the account block (a key never enters through the environment, D20).
- **Runner-owned clocks (REQ-603, D12).** `scripts/lib/worker-runner.cjs` starts a worker with the prompt on stdin,
  reads its event stream, and enforces the pass timeout and the stall window itself: a worker that never exits is
  `FAILED-TIMEOUT` and is stopped; one that stops emitting is `FAILED-STALL`; a key-source fault stops it before any
  model call (`STOPPED-KEY-SOURCE`).
- **Codex adapter (`scripts/lib/orch-worker-codex.cjs`, REQ-602, D26).** `codex exec --json --output-schema`, the
  sandbox never `danger-full-access`, `CODEX_HOME` set, the verdict read from the last agent message, `classifyError`
  (LIMIT, BUDGET, OVERLOAD, AUTH with an until time, `scripts/lib/worker-errors.cjs`). The CLI exposes no key source in
  its stream, so the proof is `codex login status` before the launch: a login that does not match how the account pays,
  or no login, stops the job; text the kit cannot read is `unconfirmed`. Registered in the credit lane's worker table.
- **Verdict schema (REQ-604, D13, D47).** `scripts/lib/worker-verdict.cjs`: `verdict` (PASS, CHANGES_REQUESTED, ERROR),
  `summary`, `filesTouched`, `head`, `requirements`. A missing or malformed field, exit 0 with no verdict, or a claimed
  id the verdict does not judge is `FAILED`; another head is `FAILED-STALE-VERDICT`; a denied tool is `INCOMPLETE`.
- **Claude Code adapter in account mode (REQ-603 to REQ-605).** `launchArgs` carries `--max-turns`, `--permission-mode`,
  `--permission-prompts none`, `--settings <pin>` and `--json-schema`; `accountEnv` uses the allowlist;
  `structuredVerdict` reads the result's `structured_output`. `gateHookEntries` gives the `--settings` pin a
  `TaskCompleted` and a `Stop` hook that run the lane's gate through the new `hooks/claude-code/lane-gate.cjs`: a
  failed gate is exit 2 with the gate output as the reason. Every entry carries the marker `builder-pipeline-lane-gate`
  and `removeKitHooks` takes them out again. The pin's path comes from the launch options (the preflight writes it).
- Tests: `tests/orch-worker-codex.test.mjs` (stub `codex` on `BUILDER_CODEX_WORKER_BIN`,
  `tests/fixtures/orch/stub-codex.cjs`) and `tests/orch-worker-claude-code.test.mjs` (the stub worker). The credit
  lane's own exports are unchanged.
### Added — M3 placement over accounts (2.0.0 line)

- **`placement()` walks the account list (REQ-301 to REQ-304; plan decisions D1, D3, D24).** A run records its
  accounts at init (`accounts`, registry order; the state-file field that names a lane's account is still `seat`).
  Placement filters them by the lane's role (`roles` empty = any; a lane needs module-builder) and content class, puts
  `pays: api-key` accounts last, and reads percent or USD budgets alike: at or above `budget.hard` the account is not
  ready and the line names the cap; at or above the soft limit (`budget.soft`, else `softLimitPct`) it takes only a
  job marked needs-account and a plain job reads `NEEDS-IT-ONLY`; a reading older than `usageStaleMinutes` is
  unmeasured and only the first account in order may launch unmeasured. `next` prints one `SKIP <account>: <why>` line
  per account passed over. A 1.0 run state (`seats`, `limits`) is read as synthetic accounts and placed exactly as 1.0
  did (`tests/orch-placements-golden.test.mjs` stays green); it is never written back in the old shape (REQ-311).
- **gate-launch over accounts (REQ-303, REQ-305, REQ-308, REQ-313; D12, D31, D49).** The launch line carries the
  account, its `maxTurns` and `timeoutMinutes` (refused naming the field when missing), the model and `unpriced` when
  the pricing table has no rate for it, and `--max-budget-usd` as a backstop that is never a cap; `{account}`,
  `{maxTurns}` and `{timeoutMinutes}` fill the launch command (an account's own `command` wins). A launch on an
  api-key account writes `account.paid` to events.jsonl and a row to the project's decision log (`paths.decisions`).
  A hard cap or soft limit raised in §16 since init refuses the launch until a decision-log line carries the account,
  the field, the old and the new value. An account's `smokeCommand` re-runs before its first launch in a run when the
  last pass is older than `usageStaleMinutes`; a failure refuses naming the account (`scripts/lib/orch-preflight.cjs`
  `smokeDue`, `runSmoke`).
- **`scripts/lib/account-errors.cjs` — `classifyError(response)` (REQ-306; D35, D46).** One rule for every worker
  adapter: `{ status, headers, body, text }` → `{ kind, until, reason }` with kind LIMIT (429 + Retry-After, or a
  usage-limit refusal text with a reset time such as "resets at 3pm (Europe/London)"), BUDGET (400/402/403/429 with a
  budget body, or `resetsAt`), OVERLOAD (529, 503 or an overloaded body; `until` is the next backoff step) or AUTH
  (401, a 403 auth body, an expired credential); null for a plain job fault. The Claude Code adapter re-exports it.
  LIMIT, BUDGET and AUTH mark the account not ready until `until` in `<orch root>/accounts-readiness.json`
  (`scripts/lib/orch-accounts.cjs`); OVERLOAD is never an account state; the global 429 record is unchanged.
- **The retry rule (REQ-310; D46).** `orch-accounts.cjs` `runWithRetry()`: on LIMIT, BUDGET or AUTH the job runs once
  more on the next ready account its roles and content class allow, and the status line says so once; on OVERLOAD the
  same prompt retries on the same account after min(10 s · 2^n, 5 min), at most `overloadRetries` (default 4) times,
  then `FAILED-OVERLOAD` with the account still ready. The clock and the sleep are injected; no test sleeps.
- **Readiness inside every orch command (REQ-307, REQ-309; D31).** `status`, `next`, `claim` and `gate-launch` run the
  full readiness assessment (every probe, every usage reader) before placing; every other command runs it when the
  record is older than `usageStaleMinutes`. `status` prints one line per account with its state, the reading and its
  time, and `budget warn <used> of <cap>` at or above the soft limit, on the account line and the lane row (REQ-313).
- **Shadow placement (REQ-312; D52).** `features.accounts.placement: shadow` computes the account the rule would
  choose, writes a `placement.shadow` event `{ chosen, reason, placed }` and places the 1.0 way (first ready account by
  order).
- **`accounts migrate` rewrites finished run states (REQ-311; D34).** Every state with no LAUNCHED or STALLED lane
  gains `accounts` and a lane `account` beside its `seat`; the original is archived as `state.json.bak`.
- Tests: `tests/account-errors.test.mjs` (the four kinds, the per-account record, the retry rule with an injected
  clock, the budget warning, the decision-log row), `tests/orch-preflight.test.mjs` (the smoke re-run),
  `tests/orch-state.test.mjs` (placement cases, shadow, the 1.0 fixture, gate-launch refusals),
  `tests/accounts-migrate.test.mjs` (the state rewrite). The rig puts stub `claude` and `codex` executables first on
  PATH, so no orch test probes a real harness.

### Changed

- Placement now reads `features.accounts` (the account list, `softLimitPct`, `usageStaleMinutes`, `placement`,
  `overloadRetries`) instead of the 1.0 `seats` / `limits` keys; `legacyView()` serves only the credit lane's headless
  runner and the golden fixture. `orch usage <run> <account> <pct | $usd>` and `usage-read <run> [<account>|all]` take
  account names; `creditContext()` carries `fallbackAccounts`, the api-key fallback chain in registry order.

### Added — M2a readiness assessment (2.0.0 line)

- **`scripts/lib/accounts.cjs`: a pure readiness assessment (REQ-201, REQ-202, REQ-206, REQ-207, REQ-209, REQ-211,
  REQ-212; plan decisions D3, D46, D51).** `assess(account, probes, usage, now)` gives one verdict per account: name,
  state (`ready`, `not ready` with a reason, or `unmeasured`), note, roles, version, budget with its `used` reading,
  and `until` for an AUTH reason. A credential that expires inside `authMinMinutes` (default 120) or has expired reads
  `not ready (AUTH until <time>, run claude auth login)`; no expiry leaves the state unchanged. An account with
  `smokeCommand` whose last pass is older than `smokeMaxAgeHours` reads `ready (read-only: smoke stale)`. A key
  account whose spend nobody can read reads `ready (balance unmeasured)` and `assessAll(settings, readings, now)`
  sorts it last, ready accounts first. Every string the assessment carries passes the outbound guard's secret shapes
  and a match becomes `<redacted: <kind>>`, never the text.
- **Usage sources (REQ-203, REQ-210, REQ-212).** Each reading carries `source` (`measured`, `estimate`,
  `unmeasured`) and `at`; measured beats estimate; `renderLine` prints `42 % (measured 09:14)`, `~40 % (estimate
  09:30)`, `unpriced (estimate …)` for a model with no pinned rate, and `unmeasured` for no reading, never `0 %`.
  Readers: `usageCommand` text (`$X of $Y`), the gateway snapshot JSON (`spend`, `maxBudget`, `budgetResetAt`), and
  the Codex session `rate_limits` (`scripts/lib/codex-ratelimits.cjs`: the last `token_count` record of the newest
  rollout under `<CODEX_HOME>/sessions/**`; the window closest to its limit binds). A Claude plan account has no
  reader and stays unmeasured.
- **Built-in probes (`scripts/lib/account-probes.cjs`, REQ-208, REQ-211, REQ-202).** Claude Code: `claude auth
  status` JSON (`authMethod`, `configDirectory`; exit 1 = signed out) or the account's key file plus `apiKeyHelper` in
  its settings.json (the key file is tested for presence only). Codex: `codex login status` read from stderr and the
  exit code (ChatGPT login, API key, not logged in; no plan tier), with the expiry read from `auth.json`. Probes run
  with `spawnSync` under a timeout in an allowlisted env (`PATH`, `HOME`, locale, plus `CLAUDE_CONFIG_DIR` or
  `CODEX_HOME` = the account's config dir; never the parent's `ANTHROPIC_*`, `OPENAI_*`, `CLAUDE*` or `CODEX*`).
  `collect(account, paths, io)` gathers the probe, the smoke record, `versionCommand` and every usage reader for
  `assess`. The `PROBES` map is keyed by worker; Antigravity and gateway probes (M2b) are its named extension points.
  Tests: `tests/accounts.test.mjs`, `tests/accounts-probes.test.mjs` (stub executables in a temp dir, no real
  harness runs), `tests/codex-ratelimits.test.mjs`.

### Added — M1 account registry (2.0.0 line)

- **`features.accounts` (REQ-101 to REQ-106, plan decision D33).** The registry of the accounts the orchestrator may
  place lanes on: per account a worker (`session`, `claude-code`, `codex`, `api-key`, ...), who pays, a content
  policy, roles, a family, a config dir, a start command and a budget (`percent` or `usd`, soft and hard, with a
  renewal period). Names follow one rule (lowercase, 16 characters, a reserved list) and the loader refuses a value
  shaped like a secret, naming the kind and never the text (REQ-105). `scripts/lib/account-paths.cjs` names every
  per-account path under `~/.builder-pipeline/accounts/<name>/` (or `BUILDER_ACCOUNTS_HOME`).
- **The 1.0 seat keys are refused or warned about.** `features.orchestrator.seats`, `limits`, `secondaryConfigDir`
  and `credit` are an error while the orchestrator is on and a one-line stderr warning while it is off, both naming
  `npx builder-pipeline accounts migrate`.
- **`npx builder-pipeline accounts migrate [--dry-run]`.** Rewrites the seat keys into accounts (`primary` as the session,
  `secondary` as a Claude Code account with its config dir and start command, `credit` as an api-key account with a
  USD budget and the credit guards), in the `pipeline-settings` block only, with a `PIPELINE_PROFILE.md.bak` backup;
  a second run changes nothing, and a run holding a LAUNCHED or STALLED lane refuses. The golden fixture proves the
  migrated registry places every 1.0 case as before (REQ-106); finished run states are read unchanged (REQ-311).
- The 1.0 placement and credit code reads the registry through `legacyView()` until M3 replaces it; the template §16
  carries an `accounts` line instead of the seat keys, and FEATURES.md names the Accounts row.
- Tests: `tests/accounts-migrate.test.mjs` (the block rewrite, the backup, idempotence, the live-run refusal, the
  legacy warning), `tests/orch-placements-golden.test.mjs` (the migrated registry against the golden fixture),
  `tests/orch-state.test.mjs` (the registry read by placement), `tests/cli-commands.test.mjs` (the `accounts` command
  in the usage text and the README), `tests/pack-prose.test.mjs` (the `features.accounts` name).

### Added — M0 accounts spec and decisions (2.0.0 line)

- **Accounts spec (`specs/accounts.spec.md`).** The requirements oracle for the 2.0.0 "accounts" release: REQ-101 to
  REQ-1406 in EARS phrasing with an INVARIANTS block and an Amendments table (plan decision D45), 151 Given/When/Then
  criteria, ratified by the owner on 16 November 2026. Checked with the kit's own spec stage: the kit now carries a
  maintainer-only `PIPELINE_PROFILE.md` with `features.specAuthoring` on, a `DECISIONS.md` (D1 to D60) and a
  `DEFERRED_TASKS.md`; none of them ships (`tests/package.test.mjs` skip list, `tests/pack-prose.test.mjs` scan).
- **Golden placement fixture (`tests/fixtures/orch-placements-1.0.json`, REQ-106).** 36 placement decisions of the
  1.0 seat rule, captured before the account registry replaces it; `tests/orch-placements-golden.test.mjs` holds the
  1.0 rule to them and `accounts migrate` is proven against the same file.
### EXPERIMENTS measurement sections (REQ-801, REQ-901, REQ-1211, REQ-1401)

- **EXPERIMENTS.md §16 to §20 and a decision row in every section.** §16 `familyReview`, §17 `boardLoop` and §18
  `remoteLanes` state what the 2.0 build adds, how to opt in, the exact measurement and the keep or drop rule. §19 is
  a reserved skeleton; §20 holds the kit's own measurements (time to first value, false-positive rates of the
  default-on checks) with empty tables. Every section §1 to §20 ends with a dated
  `**Decision (<date>).** keep | drop | not yet measured — <number or "no measurement">` row; today no section says
  keep, because no measured criterion holds yet. Test: `tests/experiments.test.mjs` (sections 1 to 20 present, a
  non-blank decision row in each, a keep row never on "no measurement").

### Time to first value (REQ-1404)

- **`first-value` script and test.** `npx builder-pipeline run first-value [--json] [--keep]` creates an empty git repository in
  a temporary folder, packs the checkout with `npm pack`, installs the tarball there, then runs `npx builder-pipeline inventory`
  and `npx builder-pipeline run claims-check --files README.md` in that project. It prints the wall time and the time of each
  step. `--json` prints the numbers; `--keep` leaves the folder. Test: `tests/first-value.test.mjs` fails above 300 s
  and on an accepted unknown flag. The first measurement is in EXPERIMENTS.md §20.

### False-positive rates of the default-on checks (REQ-1405)

- **EXPERIMENTS.md §20 false-positive table filled.** `check-ledgers`, `claims-check`, `output-check`, `fix-rate` and
  `inventory` ran on four public repositories (`expressjs/express`, `fastify/fastify`, `pallets/flask`,
  `ruvnet/claude-flow`, shas in the table). Every finding was classified by hand. Rates: 0% for `check-ledgers` and
  `output-check`, 1.1% for `inventory` (two items on `claude-flow`: a skill folder without `SKILL.md`, a note listed
  as an agent); `claims-check` and `fix-rate` produced no finding on repositories without a pipeline run. No check is
  above 20%. Doc-only change; `tests/experiments.test.mjs` keeps §20's decision row checked.

## [1.1.0] — 2026-11-16

### Added

- **Spec-trace checker (`spec-trace-check`, `features.specTrace`, default off).** Every requirement id declared in
  `features.specTrace.requirements` must have a test (a whole-token mention in a file under `tests` matching
  `testPattern`) or a requirement-pack step under `packs` — one of the template's four verbs: `assert`,
  `by-design <cite>`, `gap`, `skipped`. A plain mention in a pack is a note and traces nothing; a `by-design` step
  without its citation is `UNCITED` and fails. An `UNTRACED` id fails the readiness gate (new item in
  `skills/module-readiness-check.md`; P6 of the playbook and `references/gate-checks.md` name the check and its
  `specTrace: not configured` line). Positive controls: requirement files declaring zero ids, or no test/pack file
  read, fail rather than pass. Settings are validated at load (`idPattern` / `testPattern` regexes, path lists, and
  `tests` or `packs` required while on). Tests: `tests/spec-trace.test.mjs` (library, settings, CLI on a fixture
  project, readiness prose); `pack-prose` covers the new feature's not-configured branch.
- **Spec authoring stage (opt-in, `features.specAuthoring`).** A stage before Phase 1 that turns an intent into one
  ratified file per module, `<specs>/<key>.spec.md`: the intent verbatim, scope, actors, requirement rows
  (`behaviour` · `refusal` · `effect` · `constraint`), Given/When/Then acceptance criteria (`assert` · `by-design`
  citing a decision · `gap` citing a registry row), an OpenAPI 3 contract whose operations name the rows they serve
  in `x-req`, oracle amendments (`pending` until a person rules — never invented into the rows) and open questions.
  The `spec-author` skill (`skills/spec-author.md`) writes it and stops; a person ratifies. `templates/spec.md`
  installs as `specs/spec.template.md`. `scripts/spec-check.mjs` holds the shape and the traceability both ways
  (every row has a criterion, every operation names rows that exist and declares a 4xx, every non-constraint row is
  reached by an operation), refuses a ratified spec with anything still open, and with `--ratified` refuses a draft.
  `--rows` prints the §3 requirements-tracker rows, `--pack` the requirement-pack skeleton
  (`templates/requirement-pack.md` shape), `--contract <out.json>` the document `features.contractOracle.spec`
  points at. The pipeline gains step 0.7 (spec gate: exit code, never prose; `not configured` is recorded and the
  brief's scope stands as before); the planner, the module brief, the requirement-pack template and profile §3 name
  the spec as the module's row source. Tests: `tests/spec-check.test.mjs` (fixture `tests/fixtures/spec/`).

### Changed

- **EXPERIMENTS.md §10 keep criterion measures what the review does.** FIX rows alone could not judge it (three
  well-formed plans built green first); the criterion now also counts the builder's `GUESS:`-marked decisions the
  review named and the planner's unrecorded contract drifts it caught, and fixes the review's context (every file the
  plan cites). Doc-only.
- **EXPERIMENTS.md §10 records a sample `planReview` run.** Three `module-planner` plans on a kit-internal test service,
  each reviewed blind and built: review at about a third of the planner's cost, 22 of 28 silently settled builder
  decisions named, four unrecorded contract drifts caught, zero FIX rows to prevent because every build was green
  first. Call: keep off; the note proposes counting silently settled decisions in the next trial. Doc-only.
- **EXPERIMENTS.md §5 says what `mutationGate` is.** The flag is a recorded intent, not a gate: nothing in
  `mutation-step.mjs` reads it, so `experimental-on` never blocks a run. The entry now says so, ties the eventual
  threshold to the logic-only score, and records a kit-internal sample run (two small modules, 87.8/75.6% → 97.6/94.4%
  after the step's own survivor rows were written; logic-only never under 91.9%; call: keep off). Doc-only.

### Fixed

- **The mutation step's payload/logic split is by the mutant's position, not the line's text.** `mutation-summary.cjs`
  classified every survivor on a line matching `features.mutation.payloadPattern` as payload, so a boundary mutant on
  the guard of a one-line `if (limit < 1) return fail(...)` (`<` → `<=`) was folded into the single payload row
  instead of becoming a tester row. It now compares the mutant's `location.start.column` with the pattern's match
  position on that line: before the match is logic, on or after it is payload, and a mutant with no column keeps the
  line rule. Measured on a sample run, 4 of 22 "payload" survivors were such guard mutants. Test: `mutation`
  (a guard mutant on a payload line is logic).

## [1.0.6] — 2026-11-15

### Added

- **Commit hygiene: commits and PRs carry human authors only.** The pointer block now tells every agent never to add a
  `Co-Authored-By:` trailer for an AI agent or a "Generated with …" line. `hooks/commit-msg-no-ai-attribution.sh`
  is the backstop: a git `commit-msg` hook that strips them from every commit whatever wrote it, keeps a human
  co-author and never blocks. `npx builder git-hooks [--dry-run]` arms it in a clone (the folder git runs hooks from,
  `core.hooksPath` honoured; no config change; an existing commit-msg hook is never overwritten — it is named with
  the line to add). `doctor` reports `[repo] commit hygiene: armed | missing | foreign`. The kit repo arms it for
  itself (RELEASING.md step 0). Tests: `tests/commit-hygiene.test.mjs`.

### Fixed (from the 1.0.5 CI run)

- **`board-render` could not find a board under a path with a space or a Windows short (8.3) name.** It derived its
  own folder from `URL.pathname`, which keeps percent-escapes (`%20`, `RUNNER~1` → `%7E`); it now uses
  `fileURLToPath`.
- **`hook-trust` starts git by its absolute location on Windows.** Node 18 ignored the switch that stops Windows
  from running a `git.exe` planted in the current folder (the planted program could only make the check fail,
  never pass). git is now found on an absolute PATH entry; none found → the check fails closed.

## [1.0.5] — 2026-11-15

Found by the kit's first CI run (ubuntu + windows × Node 18 / 22), which was red on all four jobs.

### Fixed

- **Hooks refused committed code on a Windows short-name path or a subst drive.** `hook-trust` and the session-sync
  hook compared the folder git reports (the final path) with Node's JS realpath, which keeps a short (8.3) name such
  as `RUNNER~1` or a subst drive letter as given. One folder then read as two, every file was "outside the
  repository", and the hooks fell back to not loading. Both sides now use the native realpath.
- **Node 18: `require('..')` was not followed by `hook-trust`,** so a rewritten parent `index.js` went unchecked
  there. Local requires are now resolved as absolute paths, the same on every Node release.

### Tests

- Linux: links are removed with `unlink` (not `rmdir`), and the npm stub no longer needs `dirname` on a PATH that
  holds only the stub. Path assertions compare in the OS spelling.

## [1.0.4] — 2026-11-15

### Fixed

- **The credit guard dir accepts the CLI's own plugin counter.** claude 2.1.318 and later write `plugins/store/<name>_builtin-<hex>.json` (a usage counter for its built-in agent-rules plugin) on every run, so `guardDirFaults` refused every credit job after the first. A `plugins/` holding only `store/` with only such files is not an installed plugin; anything else still is. Tests: one green and three red cases in `tests/orch-credit.test.mjs`.
- **`orch usage-read` survives a usage report with no percentage.** Output with no "N% used" line is recorded as a `usage.unknown` event with its first five lines; the measured usage is untouched and the next seat is read, where it used to abort the whole command. `recordUsage` refuses `null` and an empty string, which `Number()` turned into 0% used. Tests in `tests/orch-state.test.mjs`.

## [1.0.3] — 2026-11-15

Fixes from four grounded audits (docs vs code, tests, security, install lifecycle) of 1.0.2.

### Added

- **`npx builder uninstall --tool <list> | --all [--dry-run]`** removes the kit's files for those tools and its pointer block; project-owned and locally edited files are kept and named.
- **CI**: `.github/workflows` runs `node tests/run.mjs` on ubuntu + windows × Node 18/22 for pushes, pull requests and `v*` tags. Not in the package.
- **Tests**: install lifecycle, bootstrap via the package, the gate-queue CLI on a temp git repo, unpack.sh/unpack.ps1 parity, greenfield + brownfield samples end to end, fence hardening, paths.logs segments.

### Changed

- **`upgrade` defaults to the install's own tools and flags**, recorded in `builder.lock.json`; `--tool` overrides. Files a release dropped are reported `stale`; `--prune` removes them. A shared pointer speaks for every installed tool, in its file's line endings.
- **`bootstrap` run through npx adds the kit as a devDependency** at the fetched spec, so later `npx builder` runs this kit and not another package named builder.
- **`tooling/optional/session-sync-hook` is `.cjs`**, so a `"type": "module"` project still runs it.
- Docs match the code: package installs copy no scripts, Codex native layout, LG-0..LG-6, `unpack` needs `--tool`, pointer and .gitignore are automatic.

### Fixed

- After a folder → package move the vendored `.claude/hooks/kit/` copy wins over an old `scripts/` copy.
- A changed `both` choice drops its renamed copy.
- The autosync test no longer depends on a 5 s wall clock.

### Security

- **The protected-paths fence fails closed**: commands naming an outside path under any `cd`, Windows device / UNC forms and case, unplaceable shared segments, hook folders, glob deletes and whole-tree resets are judged; a hook crash blocks. MCP tools that run commands are judged as shell, path-shaped values under any key count (`file://` decoded), reads are judged too, and a file write with no path fails closed. The matcher includes `mcp__.*` (Claude Code settings and Codex hooks.json).
- **The pre-commit hook reads §16 `protected` (add-only)** and matches prefixes literally.
- **`paths.logs` is judged exactly as the bash cap writes it**: project-relative, no `..`, no `:`, no segment ending in a dot or a space, no surrounding whitespace, outside the fence's whole set (built-in, `BUILDER_PROTECTED`, §16) and hook folders, by spelling and by landing (junctions), and again after `mkdir`. Fails closed when the set cannot be read. Known limit: a junction swapped in after the last check is not caught (hooks/README.md).

## [1.0.2] — 2026-11-15

### Changed

- **Compact docs for people and agents.** README.md is now the short entry (install, setup prompt, commands, per-tool support); the deep dive moved verbatim to GUIDE.md. New FEATURES.md: one page listing every feature, how to use it, Claude Code / Codex / Antigravity support and its status. New llms.txt indexes the docs for agents. AGENTS.md / CLAUDE.md for agents working on the kit repo itself stay out of the package.
- **The pipeline skill loads lighter.** skills/build-module-pipeline.md is 376 lines (was 726): the orchestration spine stays; detailed procedures moved verbatim to seven skills/references/ files, each linked where it was cut, installed for every tool. Tests: tests/skill-references.test.mjs; pack-prose checks read the playbook plus its references.

## [1.0.1] — 2026-11-14

### Fixed

- **Every shipped file gives install-neutral commands.** The script and tool headers, the experimental
  tools' usage and error lines, the generated handoff-pack header and persona profile, the hooks and examples
  READMEs, `tooling/` docs, the profile template's §16 line and the not-installed templates (`developer-guide.md`,
  `qa-targets.md`) now say `npx builder run <x>` / `npx builder <cmd>`, with one `(folder layout: …)` note each,
  or print through `scripts/lib/run-hint.cjs`. `UNPACK.md` and the shell unpackers are folder-layout pages and
  say so in their first lines. The Markdown the CLI installs (skills, personas, copied templates) keeps the folder
  form in its source on purpose: install rewrites it in the package layout and leaves the folder layout
  byte-for-byte. Tests: `tests/invocation.test.mjs` scans every file in package.json `files` (red case included)
  and checks that a package-mode `unpack --tool all --experimental` installs no kit folder form.

### Security

- **The protected-paths hook also protects the profile's §16 `protected` globs, add-only.** `hooks/protected-paths.cjs`
  reads the one `json pipeline-settings` block of `PIPELINE_PROFILE.md` as data (its own small parser — no profile
  code is loaded, nothing from node_modules, so the `.claude/hooks/` copy works with node_modules gone) and ADDS
  each glob as a prefix (the directory before its first wildcard). It can never remove the filled list, a
  `BUILDER_PROTECTED` addition, an unlock rule or the hook's self-protection. A missing, unreadable, oversized or
  malformed profile adds nothing — the hook is then exactly as strict as before. While §16 adds anything, the
  profile itself is protected (writes, and rm / mv / del / Remove-Item / git rm|mv|checkout|restore naming it;
  `BUILDER_UNLOCK=fence` opens it), so an agent cannot shrink the list the hook reads. Trade-off: from then on a
  person (or a fence grant) edits the profile; with §16 `protected` empty it stays writable, since an edit there
  can only add protection. Not seen: a glob that deletes it and a whole-tree reset, as for every protected path.
  Tests: `tests/protected-paths-profile.test.mjs`.
- **The profile fence fails closed and fences exactly one file (security review of the above, three MEDIUM
  findings).** (1) The shell rule no longer matches a list of remover words, which `/bin/rm`, `\rm`, `rm.exe`,
  `git -C . rm`, `git -c k=v checkout`, `--git-dir=`, truncate, `find -delete`, `dd of=`, shred, install,
  `cp /dev/null`, a bare `>` redirect and tee all got past: any pipeline that names the profile — by spelling or
  by landing, after `=` or `:`, with quotes or backslashes spliced in, relative to any cd or directory operand — is
  refused unless every stage is read-only (cat, grep, `git show|diff|log` …); a data heredoc body naming it is
  not an operand. (2) The profile is no longer a bare-name prefix (which also fenced `docs/PIPELINE_PROFILE.md`,
  `PIPELINE_PROFILE.md.bak` and a folder of that name, and let the fence grant open them): it is the root's one
  file, compared by real path, and `BUILDER_UNLOCK=fence` opens exactly that file. (3) It is matched by landing
  (a junction onto the root, a link to it), and a profile that is itself a link is fenced at the link and at its
  real target; a profile-named path that cannot be placed or resolved fails closed. Known limit, documented in the
  hook and `hooks/README.md`: the hook keeps no state, so a profile that disappears or turns malformed drops
  §16's paths from the next call on — which is why the profile itself is fenced. Tests: the `finding 1/2/3`
  groups in `tests/protected-paths-profile.test.mjs` (the real file-symlink case runs where the host may make one).
- **The profile's shell fence no longer fails open on a cap or an unplaced base (second security review, two HIGH
  findings).** (1) The operand cap (256) and the base-directory cap (24) used to stop the check, so 256 padding
  operands, or enough directory operands, left the profile after them unseen: a cap reached on a non-read-only
  pipeline (or the PowerShell tool) now refuses the statement with its own reason. (2) Protection depended on
  finding the base a relative or `..` operand is resolved against: any operand whose last path segment spells
  `PIPELINE_PROFILE.md` — any case, quoted or backslash-spliced, after `=`/`:`/a glued option, with the trailing
  dots and spaces or the `:stream` Windows drops, or as the 8.3 name `PIPELI~1.MD` — is now refused by its NAME,
  whatever it resolves to; landing stays as a second layer. Read-only pipelines stay open. Trade-off: a mutating
  shell statement naming another file of that name (`rm docs/PIPELINE_PROFILE.md`) is refused too; the file tools
  still judge by landing. Tests: the `second review` groups in `tests/protected-paths-profile.test.mjs`.

## [1.0.0] — 2026-11-14

First upstream release: the kit installs as a package from a git tag and drives Claude Code, Codex and Antigravity from one source. Smoke-tested 14 Nov in a brownfield sample: Antigravity loaded 17 skills and 10 agents; Codex discovered the 17 skills and read the module-reviewer agent (own-file write scope); the owner confirmed the sample personas. Since rc.2: the genericity test carries no source names.

## [1.0.0-rc.2] — 2026-11-15

### Fixed

- **A fresh repo stays greenfield after persona-detect (N1).** `inventory`'s mode evidence no longer counts the
  profiles the roster (`personas/INDEX.md`) names: they are the kit's own proposal, still listed for review, and
  reported as `evidence.personaProfiles`. A persona the roster does not list still counts. Tests:
  `tests/inventory.test.mjs`.
- **Every run command a kit script or hook prints names its layout.** The ~40 usage, error and generated-header lines
  that said `node scripts/<x>.mjs` now come from `scripts/lib/run-hint.cjs` (`runHint(name)`, `cliHint(cmd)`): `npx
  builder run <x>` installed as a package or vendored into `.claude/hooks/kit/`, `node scripts/<x>.mjs` in the folder
  layout (unchanged there). The registry guard loads the helper like its other code (trusted, never node_modules) and
  says `ledger-row registry <ID>` when it cannot. Tests: `tests/invocation.test.mjs` (no hard-coded form outside the
  helper under scripts/ or hooks/; the helper per layout; usage lines run from a package copy).
- **unpack gitignores `logs/bash/`** (or `<paths.logs>/bash/`) the way it does `.pipeline/`, whenever the Claude Code
  hooks — bash-output-cap among them — are installed, so the first capped command no longer dirties `git status`.
  Listed once; a re-run says `skip (exists)`. Tests: `tests/gitignore.test.mjs`.
- **A fresh clone (no `node_modules`) can edit CLAUDE.md with instruction lint on.** The hook still runs its vendored
  `.claude/hooks/kit/` copy; a cited path inside a package that is not installed (the pointer block's
  `node_modules/@geopjinfo/builder-pipeline/…`) is now `not checked — not configured: … is not installed (run npm
  install)` instead of a dead path, and the hook relays that as a note and allows the edit. A missing lint script is a
  "not configured" note too, never silence. A real dead path beside it still blocks. Tests:
  `tests/package-hooks.test.mjs`.
- **registry-read-guard no longer yields in silence.** When it cannot load its profile code (differs from HEAD, not
  found) or fails, a subagent's Read is still allowed, with one stderr line: `registry-read-guard: not judging this
  read — <why>`. The orchestrator's own reads stay quiet. Tests: `tests/package-hooks.test.mjs`.
- **DESIGN.md, EXPERIMENTS.md and the adapter docs give install-neutral commands.** Their ~45 `node scripts/<x>.mjs`
  examples now read `npx builder run <x>` (`experimental/<x>` included), with one `Commands.` note at the top of each
  saying how the folder layout runs the same script, as USAGE.md already did. Tests: `tests/invocation.test.mjs`.

## [1.0.0-rc.1] — 2026-11-14

### Added

- **Release candidates can be cut.** `tests/version.test.mjs` accepts a semver prerelease (`1.0.0-rc.1`) in
  `package.json` and as the newest released CHANGELOG heading (`## [1.0.0-rc.1]`); the two must still agree, and
  `Unreleased`, a `v` prefix, a leading zero and build metadata are still refused.
- **README is the getting-started guide.** What the kit is; install from a tag (`npm i -D github:geopjinfo/builder-pipeline#<tag>`);
  the one setup prompt for Claude Code, Codex and Antigravity; greenfield vs brownfield; what setup will and will not
  touch (your items win, `builder.choices.json`, `builder.lock.json`, local edits kept); updating; extending (profile,
  overlays through choices, local hooks and gates); every command, one line each, matching the CLI usage; the per-tool
  support table from `builder doctor`. `UNPACK.md` is marked the secondary, folder-copy path. The docs a package user
  reads in place (USAGE, DISCOVERY, DESIGN, adapters, the hooks and extras READMEs) say `npx builder`, giving the
  folder form where needed. Tests: `tests/kit-location.test.mjs` (docs read in place; every kit file an installed
  document names is one the package ships).
- **Genericity check.** `tests/genericity.test.mjs` scans every file the package ships for a source project's identity:
  its names, registry / decision / ADR / ruling / plan-item id shapes, absolute drive and home paths, private IPv4
  addresses and hostnames, and email addresses, with an exact-text allowlist for the kit's own neutral examples.
- **Neutral defaults.** The personas and the playbook name the board as `<boards>/<moduleKey>.md` (§16
  `paths.boards`, default `tasks`) instead of a fixed `tasks/`; `setup-builder` no longer sends a package user to the
  kit's unshipped `tests/` (`--version` is the check there).
- **unpack installs the setup and persona-detector skills** (`builder-init`, `persona-detect`) with the pipeline skills, so builder-init's last step finds the detector.
- **Codex and Antigravity install natively; `--tool antigravity` is new.** `unpack`/`upgrade --tool codex` now
  writes `.codex/agents/*.toml` and `.agents/skills/`, `--tool antigravity` writes `.agents/agents/*.md` and
  `.agents/skills/`, both with the pointer in `AGENTS.md`, all rendered by `adapters/lib/` and passed through the
  kit-path rewrite and the lock. Selecting both writes `.agents/skills/` once and one pointer block naming both agent
  folders. Hooks stay copied, never armed: Codex gets `protected-paths.cjs` in `.codex/hooks/` and the
  `.codex/hooks.json` block is printed, not written; Antigravity gets none. `--tool all` includes antigravity.
  `--models codex.<tier>=<model>` / `antigravity.<tier>=<model>` set those tools' models (unprefixed entries stay
  Claude Code's). Claude Code now installs through `adapters/lib/claude-code.cjs` with byte-identical output.
  Tests: `tests/native-tools.test.mjs`; dotBuilder-specific tests now use `opencode`.
- **`builder inventory`, `builder choices`, `builder bootstrap`, `builder personas-check`.** The setup commands the
  `builder-init` skill names. `inventory [--json] [--threshold n]` prints the worker report plus `kitInstalled`: the
  kit's own earlier install (files in `builder.lock.json`, or kit-named items in an install from before the lock) is
  no longer listed as project items, so a re-run raises no clash against the kit itself. `choices list|set|unset|check`
  and `personas-check` run `scripts/choices.mjs` / `scripts/personas-check.mjs` in the project folder.
  `bootstrap [--tool …]` installs only the `builder-init` skill, for the tools it detects (`.claude/` or `CLAUDE.md`;
  `.codex/` or `AGENTS.md`; `.agents/`; Claude Code when nothing is found). The new command modules live in `cli/`.
  Tests: `tests/cli-commands.test.mjs`.
- **`unpack` and `upgrade` apply `builder.choices.json`; an undecided clash is skipped, never installed.** Each kit
  skill and persona (core, experimental and extras) is checked before it lands: it clashes when the project view pairs
  it with a project item, or when its destination holds a file the kit did not write. No recorded choice → `skipped
  (undecided clash)` plus a closing count; `keep` → not installed; `kit` → the project's file is backed up to
  `.builder/backup-<stamp>/` and overwritten (in `unpack` too); `both` → installed as `builder-<name>` with its
  frontmatter (or TOML) name renamed. A skipped `build-module-pipeline` takes its references with it. An invalid
  choices file stops the install before anything is written. A project with no clash installs byte-for-byte as before.
  Tests: `tests/clash-install.test.mjs`.
- **`builder doctor [--tool …] [--json]`.** Per selected (or detected) tool, each kit feature as supported, partial or
  unsupported with the reason — Codex: sandbox not narrowable per agent, `apply_patch` not judged by protected-paths,
  no agent name in hooks; Antigravity: hooks not written, whole-tool grants, no effort; dotBuilder tools: prompt files
  and playbooks held by hand — followed by the adapter's own `unconfirmed` list word for word. A report: exit 0.
  Tests: `tests/doctor.test.mjs`.
- **Usage text, next steps and README list every command.** `builder` with no command prints the setup / check /
  other groups; the unpack and upgrade next steps add `doctor`; README gains the full command table and the
  `codex`/`antigravity` rows; `adapters/codex.md` says the native layout is now what `unpack` installs.
  Tests: `tests/cli-commands.test.mjs`.
- **Per-harness renderers in `adapters/lib/`.** Pure modules (text in, `{ path, content }` out) for Claude Code (a
  move-compatible copy of the install transform, byte-identical for every persona), Codex (`.codex/agents/*.toml`,
  `.agents/skills/`, `.codex/hooks.json`) and Antigravity (`.agents/agents/*.md`, `.agents/skills/`), each checked
  against the harness's official docs, which the module cites. What a harness cannot enforce is listed in the module's
  `unconfirmed` export, and a capability typo stays read-only everywhere. `cli.js` does not use them yet. Docs:
  `adapters/codex.md`, `adapters/antigravity.md`. Tests: `tests/adapters.test.mjs`.
- **Persona detector.** `skills/persona-detect.md` reads the project, researches its domain (the tool's own web
  search, every researched claim Derived with its URL; offline = repository only), runs a census of product users,
  delivery roles and governance approvers with a refusal list, and writes a fenced `personas/` library from
  `templates/personas/` (WHY, USAGE, INDEX, census, profile template). `personas/INDEX.md` carries one json roster
  block (`id`, `name`, `set`, `confirmed`, `routes`, optional `file`, `render`, `tier`); nothing becomes an agent
  before the human confirms it, and a refresh proposes additions and changes only, never overwriting a confirmed
  persona. A thin project takes its input from a six-question interview answer set. `scripts/lib/personas.cjs`
  (`parseRoster`, `validate`, `toNeutralAgent`, `mergeProposal`) and `node scripts/personas-check.mjs [dir]
  [--render <out>] [--json]` hold the roster and render confirmed personas as neutral read-only agent files.
  Tests: `tests/personas-detect.test.mjs` (30 cases).
- **Setup starts from the AI tool, and a project's own items win.** `SETUP_PROMPT.md` is now one paste-ready line
  (`bootstrap`, then the new `builder-init` skill). `scripts/lib/inventory.cjs` (+ `scripts/inventory.mjs`) lists
  every existing skill, agent, persona, playbook and hook across the harness folders, calls the repo greenfield or
  brownfield with its evidence, and scores each item against the kit (same name, same content, token-Jaccard
  wording); `scripts/lib/choices.cjs` (+ `scripts/choices.mjs`) records the human's per-item keep / kit / both in
  `builder.choices.json`, and `applyChoices()` skips and reports any clash without a recorded choice. The skill
  reviews every item with a verdict and reasons, waits for the confirm, records, installs, verifies, then runs the
  persona detector. Tests: `tests/inventory.test.mjs`, `tests/choices.test.mjs`.
- **The kit is an installable package.** `package.json` is no longer private: name `@geopjinfo/builder-pipeline`, a
  `builder` command (`cli.js`), `files` (every folder and document the CLI reads; the kit's own `tests/` stay out),
  `engines.node >=18` (the floor `cli.js` enforces), `license` (UNLICENSED until one is chosen) and `repository`.
  Install from a tag: `npm i -D github:geopjinfo/builder-pipeline#<tag>`; `npx builder --version`. Tests:
  `tests/package.test.mjs`.
- **`builder run <name> [args]`** runs a kit script from the package with the project as its working directory
  (`BUILDER_PROJECT_ROOT` names it); no name lists them, a path-shaped or unknown name is refused. Installed as a
  package, `unpack` copies no scripts or oracle adapters into the project, the installed prose says
  `npx builder run <name>` instead of `node scripts/<name>.mjs`, and `verify` looks for the scripts in the package.
  A kit copied in as `builder/` is unchanged. Tests: `tests/run-from-package.test.mjs`.
- **`builder.lock.json`** records the sha256 of every kit-owned file the kit writes. `upgrade` keeps a kit-owned file
  changed since then and reports it `kept (local edit)`; `--force` overwrites it after the usual backup. Project-owned
  files are not locked; an install with no lock upgrades as before. Tests: `tests/lock.test.mjs`.
- **The kit names itself where it is installed:** as a package, installed Markdown, the pointer block and CLI output
  say `npx builder …` and `node_modules/<package>/<file>`; a `builder/` copy is byte-identical to before. Tests:
  `tests/kit-location.test.mjs`.

### Security

- **`protected-paths.cjs` finds a link maker anywhere in a statement.** The statement-lead list is a list of
  prefixes, and a prefix not on it hid the maker: `find … -exec|-execdir|-ok ln -s <protected> …`, `flock`, `busybox`,
  `doas`, `ionice -c3` leads and a PowerShell `ForEach-Object { New-Item -ItemType Junction … }` block were allowed.
  A token-bounded maker word now starts a statement of its own and its operands are judged as at a head; read-only
  pipelines and data heredoc bodies are left out unless the command could run what it wrote.
- **Any CR in a shell command is not understood** by the heredoc lexer (fails closed): bash ends a line on `\n` only
  and compares a heredoc end line with its CR, so a lone or trailing `\r` moved the body boundary.
- **Read-only verbs:** `-O` inside a flag cluster (`git grep -nO'cmd'`, also spelled with quotes or a backslash) and
  git's `--open…`/`--ou…` prefixes are writing options, so such a pipeline is no longer read-only.
- **A hook never runs code from `node_modules`.** Installed as a package, the kit's scripts sit in agent-writable
  `node_modules/`, outside the project's history; no hash taken in that tree can vouch for it. So the hooks never
  load from there: unpack/upgrade copy the scripts the Claude Code hooks use (profile, board-freshness, bash-cap,
  reanchor, board-render, instruction-lint and their local requires) next to the hooks, into the `kit/` folder of the
  installed Claude Code hooks (mirroring `scripts/`) — kit-owned, locked in `builder.lock.json`, committed with the
  project and checked against HEAD by `hook-trust.cjs` like any project file. `hook-trust.cjs locate()` refuses any
  candidate that is, or requires, a file under `node_modules`. The folder layout is unchanged (hooks load the
  project's `scripts/`); Codex gets only `protected-paths.cjs`, which loads no kit script. Tests:
  `tests/package-hooks.test.mjs` (works with `node_modules` deleted after unpack; a committed vendored file that
  requires into `node_modules` is refused; no vendored copy means "not found", never a fallback).

### Fixed

- **A data heredoc is judged by its target, not its body.** `cat > notes.md <<'EOF'`, `tee [-a] f <<'EOF'` (stdout
  may go to `/dev/null`) and a lone `git commit -F - <<'EOF'` whose body quoted a redirect or a link into a
  protected folder were refused as a write or link they never make. The write-shape, link and `cd` stages now read
  the command without its data heredoc bodies — only when the command is made of data statements alone and runs no
  shell or interpreter; `git commit -F -` counts as inert only as the whole command (it runs config-driven hooks).
  Tests: `tests/fence-heredoc-links.test.mjs` (46 cases).
- **`board-check-all` works from the package, and `--fix` never passes after a crash.** It spawned
  `scripts/board-progress.mjs` and `scripts/board-render.mjs` relative to the working directory, so installed as a
  package every board failed with "Cannot find module"; `--fix` then printed PASS, exit 0. The siblings are now
  resolved beside the script, the project is `BUILDER_PROJECT_ROOT` or the cwd, a child that fails under `--fix`
  fails the run, and the advice names the layout's own form (`npx builder run board-check-all --fix`). `gate-queue
  board` had the same cwd-relative spawn; `board-render` run from `node_modules` without `BUILDER_PROJECT_ROOT` took
  the package for the project. Tests: `tests/package-layout.test.mjs`.
- **`builder run` lists each script once, and `board-progress` takes a board key.** `experimental/page-shell` (a
  `.cjs` and an `.mjs`) was listed twice; `board-progress rooms` now resolves `<paths.boards>/rooms.md` like
  `board-render <key>`. Tests: `tests/package-layout.test.mjs`.
- **The hooks find the kit in the package.** `board-render.cjs` and `instruction-lint-on-edit.cjs` looked only in
  `<project>/scripts/`, which an npm install never creates, so both were silent no-ops ("board-freshness.cjs not
  found", "profile.cjs not found"). Every hook now resolves a kit file through `hook-trust.cjs locate()`: the
  project's `scripts/` copy (folder layout), else the copy unpack vendors beside the hooks (package layout — see
  ### Security), both checked against HEAD. `registry-read-guard`
  names `npx builder run ledger-row` in the package layout. Tests: `tests/package-hooks.test.mjs`.
- **A new repo reads as greenfield after the kit installs itself.** `inventory` called a bare `npm init` repo
  brownfield: `"main": "index.js"` counted although no `index.js` exists, and the `builder-init` skill bootstrap just
  wrote counted as an existing item; after unpack, the kit-only pointer block in an instruction file and (folder
  layout) the copied `scripts/*.mjs` counted too. Now an entry point counts only when its file exists, the files the
  lock records (or, before the lock, the kit's script copies) are not source, an instruction file holding only the
  kit's pointer block is not evidence, and `existingItems` leaves kit-installed items out. Tests:
  `tests/setup-flow.test.mjs`.
- **The persona library is read through its roster.** `inventory` listed `personas/{WHY,USAGE,INDEX,_TEMPLATE,
  _census}.md` as five project personas and missed the real profiles. It now reads the roster in
  `personas/INDEX.md` (`scripts/lib/personas.cjs`: `<set>/<id>.md` or the entry's `file`, named by the id), walks the
  set folders when there is no roster, and never lists the library's own files. Tests: `tests/setup-flow.test.mjs`.
- **`choices set` refuses a key that names no kit item; `choices check` flags one.** A typo was recorded with exit 0
  and the real clash stayed undecided, so it was skipped in silence. The error lists the kit's keys; unpack notes an
  unknown recorded key. Tests: `tests/setup-flow.test.mjs`; `tests/choices.test.mjs` and
  `tests/cli-commands.test.mjs` now record a real kit item instead of the project's `skill:code-review`.
- **"both" is refused for a pipeline seat, and `verify` fails when a seat is not the kit's.** A seat installed as
  `builder-<name>` while `build-module-pipeline` dispatches `module-reviewer` and `reviewer-write-guard.cjs` guards it
  by name, so the project's same-name agent ran as the final gate. The seats are computed from the kit
  (`inventory.cjs pipelineSeats`: the personas the kit skills name, plus the write-guard's reviewer); `choices set`
  refuses "both" for one and offers keep or kit, `choices check` flags a hand-written one, unpack stops before writing
  anything, and `verify` checks every seat in every installed persona folder is the kit's file (locked) under its own
  name — a kept, renamed or missing seat FAILs. Non-seat items may still be "both". Tests: `tests/setup-flow.test.mjs`;
  the codex "both" case in `tests/clash-install.test.mjs` now uses a non-seat persona.
- **bootstrap is stable across re-runs, and its lock is not taken for an install.** Run 2 detected Antigravity from
  the `.agents/skills/builder-init/` run 1 wrote; detection now counts a tool folder only when it holds a file the
  lock does not record (an empty folder still counts). Bootstrap's lock records only what it wrote and is marked
  `"bootstrap": true`: over an install from before the lock, it no longer turns every kit file into a "foreign"
  clash (upgrade skipped them all) — unpack/upgrade drop the mark. SETUP_PROMPT.md says bootstrap writes the lock.
  Tests: `tests/setup-flow.test.mjs`.
- **A setup with nothing to decide leaves an empty `builder.choices.json`.** unpack writes `{ "version": 1, "items":
  {} }` when there was no clash to decide and the file is absent (not on `--dry-run`, not when a clash was left
  undecided), so the setup commit records that the confirm gate ran; the builder-init skill says so. Tests:
  `tests/setup-flow.test.mjs`.
- **The autosync contention test no longer races a timer.** The holder kept the lock for a fixed 3 s; under full-suite
  load the second trigger's interpreter could start after that, find no lock and exit 3 instead of 20. `autosync.py`
  gains a test aid, `--release-on <path>` (with `--hold-lock`, release once the path exists), and the test holds the
  lock until it has checked the second trigger, then releases it. Tests: `tests/autosync.test.mjs`.
- **The docs the install points the agent to are install-neutral.** `DISCOVERY.md` §5 said `node builder/cli.js
  verify`, §3 cited `builder/examples/…` and `builder/tooling/…`; `USAGE.md` had nine `node scripts/<x>.mjs`
  commands; the persona library said `node scripts/personas-check.mjs`. They now say `npx builder …` /
  `npx builder run <x>`, with one line for the folder layout. Tests: `tests/package-paths.test.mjs`.
- **No installed file names a path that does not exist in the package layout.** `tasks/README.md` and the session
  board template said unpack "installs `scripts/board-progress.mjs`"; personas and skills cited
  `skills/references/…`, `skills/state-template.md`, `scripts/lib/…` and `skills/persona-detect.md` with no
  location; builder-init named `PIPELINE_PROFILE.template.md` with no location; upgrade's next steps said "diff …
  against builder/"; verify labelled its check `scripts/board-…` while checking the package. Kit-located paths are
  now written `builder/<path>` (rewritten to wherever the kit is), the rest name the script or skill. Tests:
  `tests/package-paths.test.mjs` (scans every installed Markdown file for codex, antigravity and Claude Code).

## [0.16.0] — 2026-11-12

### Security

- **The optional index hooks start committed code only.** `tooling/optional/session-sync-hook.js` used to start the
  interpreter named in a file inside the git-ignored index directory, on `autosync.py`, with no check; the post-merge
  block `sync-hook.sh` installs did the same. An agent that wrote either could have its code run on the next session
  or merge, outside the permission prompt. Now:
  - the hook starts Python only when every entry of the folder holding `autosync.py` is a plain file equal to its
    blob at HEAD (`hook-trust.cjs`, installed beside it) and no committed file is missing;
  - the interpreter is `INDEX_PYTHON`, else the tool venv (`INDEX_TOOL_VENV`, default `graphifyy`) that `uv tool dir`
    or pipx reports, found outside the project, never a recorded path;
  - Python runs `-I -B` with an unused pycache prefix, no inherited `PYTHON*` and `NoDefaultCurrentDirectoryInExePath`;
  - the merge block checks the hook and `hook-trust.cjs` against HEAD and runs the hook with `--trigger merge`, so
    both triggers share one implementation; `sync.py` runs `-m graphify` with `-P`.

  Three new tests (an untracked module, an edited script, a recorded interpreter) fail on 0.15.5 and pass now; the
  positive control runs the sync for both triggers.

### Added

- **Worktree sweep lists orphan folders** (with `prefix` set): folders beside the primary that `git worktree list`
  does not know and that hold no `.git`, with their size. Listed only, never removed — that is a recursive delete.
- **Briefs carry a context budget.** `templates/module-brief.md` and `templates/orchestrator-worker-brief.md`: the
  thread dispatches and decides only, heavy steps go to one sub-agent that returns at most 10 lines, long runs go
  detached, and `state.md` is updated after every step. Every tier output goes under the worktree's gitignored logs
  dir, never `../` or the worktree root. The worker brief checks the deferral registry on entry.
- **A provider-token wiring kind**, documented in `examples/wiring/README.md`: the `provider` kind skips
  `{ provide: TOKEN, use* }` bindings by design, so it was blind to them.
- **A tracked git-hooks folder is an instruction file** in the `instruction-trailer.cjs` example.

### Fixed

- **Worktree sweep:** a `git worktree remove` whose folder survives is `FAIL … at rmdir`, never `SWEPT`.
- **`wiring-check`** drains stdout/stderr before it exits; a bare exit after many lines could cut a piped `--list`.
- **`orch`:** a stray file under `runs/` is no longer read as a run by `pause`, `resume` or `status`.
- **page-keeper** reads the page collection first and pins every overwrite and delete to the version it saw,
  through the page data tool; the Claude Code install grants it `ArtifactData`.
- **standards- and invariant-auditor** may run the graph-query commands when the graph trial is on; their read-only
  command list had forbidden the step the reference asks for.
- **Tiers are never run bare** by the repo-audit gate agent or the e2e harness skill: they go through
  `commands.tier`.
- **Seven project ids** in the instruction-lint, outbound-guard and reanchor examples are now neutral.

## [0.15.5] — 2026-10-30

### Security

- **`hook-trust.cjs` never starts a `git` from the current folder on Windows.** It started `git` by bare name, and
  Windows looks in the current folder before PATH unless `NoDefaultCurrentDirectoryInExePath` is set. A `git.exe`
  planted in the project would then run outside the permission prompt and answer the check itself. The check now sets
  that variable in its own process before starting git. The new test plants a stand-in `git.exe` with the variable
  unset: it fails on 0.15.4 and passes now. It skips off Windows, where a bare name is looked up in PATH only.

## [0.15.4] — 2026-10-30

### Security

- **`hook-trust.cjs` resolves a local require the way Node does.** 0.15.3 treated `require('./b')` as a path that does
  not exist and left it out of the check, while Node loaded `b.js`. The same went for a folder (`./pkg` →
  `pkg/index.js`), and `require('..')` was not recognised at all. A hook could therefore load a rewritten file behind
  such a require. No checked script in the pack uses these forms today. Specifiers now go through `require.resolve`,
  which executes nothing, so a rewritten target is refused and so is a planted `b.js` that would win over a committed
  `b.json`. Both new tests fail on 0.15.3 and pass now.

## [0.15.3] — 2026-10-30

### Security

- **`hook-trust.cjs` judges files by their real path, as Node loads them.** Node resolves a module, and the requires
  inside it, from its realpath. 0.15.2 hashed through a symlink but resolved requires from the link's own location.
  So a symlinked file holding an exact copy of a committed file passed the check, while its requires loaded from
  beside the copy, outside the repository. The same went for a folder symlink or junction holding byte-identical
  copies. The closure and the repository are now both realpath'd, and a file whose real path leaves the repository
  is refused. The new folder-junction test fails on 0.15.2 and passes now. The file-symlink test skips on hosts that
  cannot create file symlinks.

## [0.15.2] — 2026-10-30

### Security

- **`hook-trust.cjs` compares bytes with HEAD instead of asking `git status`.** 0.15.1 trusted `git status`, and
  that left two gaps. First, `status` runs `core.fsmonitor` from the repository's config, which an agent can write.
  Second, it reads the index, where `assume-unchanged` or `skip-worktree` hides a change. The check now hashes each
  file the way git hashes a blob and compares the result with `git rev-parse HEAD:<path>`. It runs git with fsmonitor
  and hooks off, replace objects ignored and no inherited `GIT_*` environment. A project file must belong to the
  project root's repository: a file inside a `.git` planted under `scripts/` is refused. A CRLF checkout still
  matches its LF blob. What it does not cover is now stated in the file: an agent that may commit, or rewrite
  `.git`, can still put code at HEAD.

## [0.15.1] — 2026-10-30

### Security

- **Hooks run only committed code (`hooks/claude-code/hook-trust.cjs`).** Every Claude Code hook used to load
  `scripts/lib/*.cjs`, or spawn `scripts/*.mjs`, straight from the agent-writable tree, and a hook runs outside the
  permission prompt. An agent that rewrote one of those files had its code run by the next matching tool call. Now a
  hook loads or spawns a project file only when that file and every local file it requires are tracked and clean
  against HEAD. Otherwise:
  - `instruction-lint-on-edit` sends a "not run" note on an instruction-file edit and never blocks;
  - `bash-output-cap` leaves the output as it is;
  - `reviewer-write-guard` keeps its default runs folder and still enforces, and `registry-read-guard` allows;
  - `reanchor-after-compact` gives the fixed re-read order without the run paths;
  - `board-render` skips the render, with a stderr line.

  `instruction-lint-on-edit` also checks that the feature is on and the edited file matches
  `features.instructionLint.files` before it starts anything; before, it spawned the lint on every edit.
  **Arming:** copy `hook-trust.cjs` into `.claude/hooks/` next to the hooks (`cli.js unpack` does). A hook that
  cannot find it loads nothing, and the guards then keep their defaults.

### Added

- **Re-anchor after compaction (`features.reanchor`, `hooks/claude-code/reanchor-after-compact.cjs`).** A
  `SessionStart` · `compact` hook hands the compacted session each run in flight: its `state.md` with the `Now:`
  line, the board and its first open phase, and the open `FIX-n` rows copied verbatim. It reads files only, with
  no model call, so a summary cannot lose where the run is. The orchestrator still re-reads the files.
- **Outbound guard (`features.outboundGuard`, `scripts/lib/outbound-guard.cjs`, `scripts/outbound-check.mjs`).**
  The one door for any step that sends an excerpt to a model. It refuses (never redacts) a denied file, a
  secret-shaped string, a value from the project's env files, or a payload over the excerpt limit. A refusal, a
  failed call and a timeout all come back as "no advice", so the pipeline never waits on it. The reasons name the
  file, the line and the kind of match, never the matched text. With the feature off, the CLI refuses everything.
- **EXPERIMENTS §12–15:** ranked plain search when the index is stale (`rankedSearch`), a raise-only review-level
  hint (`riskHint`), model-chosen order for the seeded walk with a replayable trace (`walkPriority`), and advisory
  notes on prose rules (`ruleNotes`). These are protocols only, each needs `outboundGuard` on, and none may block or
  lower a level. They came from a review of hosted decision-model use cases against the pipeline: the ideas carried
  over, the hosted service did not.

## [0.15.0] — 2026-10-29

### Added

- **Instruction lint (`features.instructionLint`, `scripts/instruction-lint.mjs`).** The instruction files
  (CLAUDE.md, AGENTS.md, `.claude/**`) are held to the repo:
  - every inline-code path resolves;
  - no bare `:N` line reference;
  - every registered figure matches its source command;
  - every enumerated set is complete;
  - count claims and incident-history phrases may not grow past a baseline (`--refresh`).

  It runs as a P7 record gate. `hooks/claude-code/instruction-lint-on-edit.cjs` blocks an agent's failing
  edit in the same turn; in that `--files` mode no figure command runs. DESIGN §17 gains two writing rules:
  never type a repo count, and a rule cites a decision id while its history stays in the decision record.
  One adopting project's audit found every high-confidence drift of this kind, and the lint now catches all
  of them.
- **Plan-gap checks.** The planner gives every Tasks row a `Files` column and leaves no placement decision
  to the builder: which file, which specs pin it, no conditional steps, no timing-dependent asserts. Files
  outside the batch row's list become a `NEEDS-RULING · scope` entry. The reviewer's new step 4 holds the
  build to `plan.md` and the diff to the row's files: an unrecorded divergence or an out-of-scope edit is a
  blocker. `output-check` requires `Files` when `features.planSchema.taskColumns` lists it. These came from
  a fresh-context plan review that caught gaps no seat had recorded.
- **The orchestrator owns the index, once per batch.** Before the split approval it runs the index check in
  the primary and asks the human, once, about docs above the embed limit. Each lane worktree gets a copy
  of the index, and lane briefs never stop to ask. Lanes in fresh worktrees had been planning with no index.
- **`orchestrator.primaryLaunch: "app-session"`** (opt-in). The orchestrator starts a primary-seat pipeline
  lane as its own app session. The adapter lists the limits that were observed, and the lane brief's first
  step refuses to run without its skills.
- **Experiments 9–11:** `tokenEconomizer`, `planReview`, and `primaryLaunch`, each with a baseline, a
  keep/remove rule and its risk.
- **A citations `dir` source may name several directories.** `source.dir` accepts one path or a
  non-empty list; every directory is read and the ids are merged into one set. Observed in an adopting
  project whose decision records live in two folders: a board citing a real record from the second
  folder failed as an invented id. Each listed directory must exist (a missing one exits 2, never
  skipped); an empty list is an invalid profile. Test: "a dir source may be an array — ids from every
  directory are merged into one set", red before the change.
- **Scaffold step: update every module-counting check in the scaffold commit.**
  `skills/scaffold-module.md` §1 step 4 — a new module folder alone can turn an oracle that lists
  module namespaces, or a fingerprint that records the module count, red; both are fixed in the
  scaffold commit and the re-baseline is labelled a count move, not a behaviour change.

### Fixed

- **The cost meter priced nothing on the current models and lost seat names.** It now has rates for
  `claude-opus-5-5` and `claude-sonnet-5-5` (table version 2026-10-29). A resumed session's copy of a
  subagent transcript no longer erases the seat type its original recorded. In one adopting project, 93
  of 97 dispatches had read as `unknown` and every one as unpriced.
- **`orchestrator-check` reported "unmeasured" (exit 0) from a worktree.** The transcript folder is
  derived from the working directory, but a run working in a separate worktree keeps its session
  transcript under the folder the session started from. A session named by `--session` or
  `CLAUDE_CODE_SESSION_ID` is now looked up in this checkout's folder first, then in every project
  folder; the newest-file fallback stays local. Test with a negative control (an unknown id stays
  unmeasured).

- **The pack's prose tests read nested worktrees as pack prose.** A worktree of this repo under `.claude/worktrees/` was walked like any other folder, so its files failed the retracted-premise and script-name checks; an adopting project's arch gate, which runs this suite, went red while a worktree existed. `.claude/` (local state only) is now skipped, with a planted-file test that fails without the skip.

### Changed

- **DESIGN.md** gains a terms block, a "costs and when this is overkill" block, the phase order in one
  line, and a "does not vary" list keyed to principle numbers.

## [0.14.0] — 2026-10-22

### Added

- **`upgrade` — taking a newer release over an older install.** `node builder/cli.js upgrade --tool <t> [--dry-run]`
  walks unpack's own source→destination mapping, so the two sets cannot drift. A kit-owned file (personas, skills and
  references, playbooks, hooks, scripts and scripts/lib, oracle adapters, experimental tooling, utility skills) whose
  content differs from the pack is overwritten after a copy to `.builder/backup-<UTC stamp>/<same path>`; a missing
  one is added. Project-owned files — `PIPELINE_PROFILE.md`, the boards and their rules, the registry, the decision
  log, the brief templates, `.gitignore` — are never touched once they exist. The pointer block now closes with
  `<!-- /builder-kit:pipeline -->` and is re-wired only between its markers; a block from an older release is
  recognised by its fixed shape and anything else is reported `kept (by hand)`. One line per file (updated / added /
  unchanged / kept-project-owned) and a summary; `--dry-run` writes nothing. Re-running `unpack` stays copy-if-absent.
  UNPACK.md § Upgrading an existing install; the `setup-builder` skill's upgrade mode runs it.
- **`node builder/cli.js --version`.** `package.json` `version` is the kit's one version source; a pack test holds it
  equal to the newest released heading here.
- **Orchestrator hardening from a second orchestrated batch.**
  - **Credit queue.** `--queue <worktree>` on credit-prep, credit-audit, credit-run and credit-review (a worktree of
    this repo only — its spend must be visible to the cap guard); the printed launcher names the queue a job is
    really in. A queue lists every refusal with its reason and no longer counts a refused job as run. Read-only kinds
    run before writing kinds, and a dirty-tree refusal names the credit job whose verdict left the files. One runner
    per queue (`runner.lock`) and one job per target worktree (a lock in the orch store), both by exclusive create
    with dead holders taken over under a guard lock.
  - **Hard caps across runners.** A running credit job reserves its budget (`running.json`); the cap check and the
    reservation are one step under a machine-wide lock, re-run before every 429 retry. A skipped retry moves the
    rate-limited verdict aside, so the job really stays queued. A negative cost counts as unreported, never as
    negative spend. `runTask` validates `task.json` again at run time, and every path checks the task id rule.
  - **Re-runs keep the meter.** `credit-run <run> <task> --rerun [--queue-only] [--cleared-by <who>]` moves the
    finished verdict aside (`verdict.prev-<stamp>.json`); the meter, the review hold and `credit-review --verdict`
    read every verdict file. Running a finished job without `--rerun` is refused. After FAILED-INTEGRITY or
    FAILED-SCOPE, a re-run needs `--cleared-by`.
  - **Review hold fails closed.** `orch merge` reads every queue of the repo for jobs that target the lane, and
    refuses a lane whose worktree folder is gone or a run that records no repo.
  - **`features.orchestrator.mechanical`** (off by default): `orch merge` resolves the hot ledger files itself from
    the three blobs, in the new `scripts/lib/orch-merge-resolve.cjs`. Version manifests take the lane's bump on top of
    the target, a changelog is merged as a union of sections (the lane's re-versioned with a note), JSON is merged by
    key, and append-only ledgers by line. This holds even when git merged two same-version bumps "cleanly". Any other
    conflict still stops, and the heads-up names both sets. Every merge git call runs git from an absolute PATH
    entry.
  - **`features.orchestrator.capacity`** (off by default): a standing lane policy. `next` prints `ADD-LANES` while
    the capacity seat is freshly measured under its percentage, and `split --measured <file>` sizes the split from
    the file's last reading. `BUILDER_ORCH_LANE_CAP` overrides the cap. `--max-lanes` must be a whole number and
    warns above the cap. The run keeps its plan file.
  - **`SELF-AUDIT <lane>`.** A WAIT-P4 lane is told to run its own seats while the credit lane is busy with other
    work and holds no seat job of the lane's own (`creditBusy`). `gate-launch --resume` accepts it only where `next`
    offers it and a lane slot is free (429 hold and the halved cap included).
  - **`CREDIT-FILL`** replaces `CREDIT-UNDERUSED`. It says how far behind pace the spend is and names light jobs to
    queue, including the gate queue's keys whose P5 docs are owed.
  - **`orch link-guard <folder> [--brief <file>]`**, also run by `gate-launch`. When a `linkDirs` entry of a lane
    worktree is a link, a brief that names any reinstall step is refused. That covers every npm install alias, yarn
    and pnpm, a recursive delete of the dir, and `git clean -x`. A reinstall there would delete through the link into
    the shared install, and no brief wording exempts it. The scan is linear on long lines.
  - **`orch launch-id <log>`** (Claude Code adapter): the session id a background launch logs, taking the copy id when
    a resume with flags started one. `usage` and `usage-read` take a seat name in any case and refuse an unknown seat
    before reading anything.
  - **`gate-queue retip <key> --tip <sha>`** re-records a key's range after a FIX. The new tip must descend from the
    base and from the recorded tip, and a GATED key is refused. Refs that start with `-` are refused, and git runs from
    an absolute PATH entry.
- **`features.claims.jestBatch`** (off by default): claims-check runs each jest config once per sha and rebuilds
  each claim's summary from the files its own patterns select. It reuses a passing result logged at the same sha on
  a clean tree. Failures are never logged; a malformed or other-sha log is refused; a busy lock falls back to the
  claim's own command.
- **Findings and review checks.** A findings location may carry any extension or be a dotfile, and a `..` segment is
  refused. A blocker under `PASS-WITH-RULINGS` is refused like one under `PASS`.
- **The live board names its uncounted rows.** `board-parse` returns the Status-table rows that sit under a
  non-counted `##` heading (the rule `board-progress` already reported on stderr), and the rendered page names them,
  so a board whose figures are a lower bound says so.
- **Merge vocabulary.** A merged row is In review in every record; Reviewed is the human's sign-off only (task-board
  template, orchestrator skill).

- **Batch orchestrator gaps, found in a first real orchestrated batch.**
  - **`orch credit-audit <run> --key K --worktree W [--tester] [--dry]`** (behind `credit.enabled`). It turns the
    P4 auditor seats of one gate-queue key, and with `--tester` the P3 tester, into credit jobs. Each job is built
    from the queue's own base..tip and changed files. Ledger paths, from the gate queue's own ledger rules, are left
    out of the auditors' scope. Seat models come from `models.strong` (standards, security, invariant, tester) and
    `models.mid` (vuln). A credit worker cannot run `git diff <range>`, so each brief lists the files to read.
  - **A WAIT-P4 protocol.** The worker-brief template, the gate-batch skill and the orchestrator skill carry it: a
    lane stops with `RESULT: PASS WAIT-P4 <key> @ <sha>`, and the orchestrator runs the seats, checks the findings,
    marks P4 and resumes the lane.
  - **`orch release-stale [--apply]`.** It lists the claims held by a paused run, a MERGED or FAILED lane, or a
    missing run, which block new claims on the same files. It releases them only with `--apply`. A live run's claim
    is never stale.
  - **Version at merge.** The skill and the brief template give the orchestrator the re-version rule for two
    parallel lanes that claimed the same version.
  - **Test slot.** The orchestrator skill now states plainly that it owns the machine's test slot and the merge
    order.
  - **`digest --check <plan>`** is tested in both argument orders.

- **The fence fences its own definition.** `hooks/protected-paths.cjs` holds the protected list and the rules that
  read it. If it were unfenced, one write could empty the list, and every later call would be judged against the
  emptied set. So whenever anything is protected, the hook's own file is protected too. It is judged by where a
  write lands (its real path) across every route: file tools, shell writes, code naming it, and a link to it or to
  the folder holding it. `BUILDER_UNLOCK=fence` opens it, as a human grant. The CI half,
  `examples/jest-tier-runner/instruction-trailer.cjs`, now counts its own installed path
  (`scripts/lib/instruction-trailer.cjs`) as an instruction file. An undeclared change to the definition fails the
  trailer check like any other instruction change.

- **`hooks/protected-paths.cjs` guards the shell route and closes the link bypasses.** The hook used to judge
  only the file tools, so a shell redirect, a `cd` into a folder before a relative write, or a link made with
  any shell command walked past it. It now also judges Bash and PowerShell calls: the accidental write shapes
  (`>`/`>>`, `tee`, `mv`/`cp`, `sed -i`), each by spelling and by where it lands; creating a link whose operand
  is protected, lies in a protected folder or contains one (the project root, a parent folder). Link makers are
  recognised after a statement lead (`X=1 ln`, `{ ln …; }`, `if`/`then`, `time`/`nohup`/`xargs`/`eval`, `$( )`,
  backticks, `cmd /c`, `bash -c`, PowerShell assignment, cast, module-qualified `New-Item`,
  `Start-Process cmd -ArgumentList '/c mklink …'`), and so are the link-shaped `subst`, `New-PSDrive`, `ndr` and
  `mount`. An operand that cannot be placed fails closed. A relative write, link operand or interpreter operand
  after `cd`/`pushd`/`Set-Location` is judged where the `cd` went, and changing into a protected folder before a
  write, a link or code is refused (reading after it is not). Code naming a protected path, through a link or
  in a nested string, is refused. A write to an existing file with more than one hard link fails closed on every
  route, and `NotebookEdit` (`notebook_path`) is judged like `Write`. The settings snippet's matcher names every
  route; `BUILDER_PROTECTED` can add prefixes and never remove one. The fence is still the profile's `PROTECTED`
  list; nothing is hard-coded. Tests run against a fake project in a temp lab and remove each link without
  recursing through it.

- **The batch orchestrator — `node scripts/orch.mjs` + `skills/orchestrator.md` (`features.orchestrator`, off by
  default).** A layer above the pipeline that turns a multi-row plan into a batch: `digest` reads a plan artifact in
  any shape (table, bullets, HTML) and marks every cell it inferred `⚠ CONFIRM` and every unused line Unmapped;
  `split` refuses while a CONFIRM is open, then gives each row a risk class, a level, a track and a dispatch by rule
  (Full → the full pipeline, Micro → one SOLO agent, Standard → `standardPipeline`, full or lite; a hint raises,
  never lowers) and groups rows that share no owned file into lanes, hot files left to the merge queue. Nothing
  launches before the human approves the split. Each lane is placed on a seat — a terminal worker on a secondary
  account, or the primary account — by fresh usage readings under per-seat `limits` (the first lane may start
  unmeasured; both full is `USAGE-HOLD`). Claims keep lanes of different runs apart; a run lease keeps two
  orchestrating sessions apart; `orch watch` / `orch wait` replace polling; a finish without a result file, or with a
  changed git config or hook, is a stall, and a stalled or failed lane is pinned by snapshot refs before anything
  else touches it. `orch merge` merges one lane at a time: built on `orch/integration` from the target's current
  tip, gated there with hooks disabled, the target moved by compare-and-swap only on green (an ff-only command
  handed back when the target is checked out). Preflight runs the project's own checks — none configured, or one
  red, is one lane. A 429 halves the lane count globally and backs off with bounded jitter. With
  `credit.enabled`, bounded jobs (code reading, record fixes, docs, sweeps, the tester and auditor seats) run on a
  headless API-credit worker under mechanical guards: building, planning and reviewing seats refused; a model floor
  from `models.strong` / `models.mid`; an exact allow list; the key source checked before any model call; tracked,
  untracked and gitignored changes held to the job's scope; git integrity hashed around the run; a `RESULT: PASS`
  line required; per-day and per-period caps; a fallback down `credit.fallback` for account faults only; and a
  review hold that `orch merge` honours. Every seat action is a project command template, so the core is
  harness-neutral; the Claude Code values and the credit worker adapter are in `adapters/claude-code.md` and
  `scripts/lib/orch-worker-claude-code.cjs`. Plan and worker-brief templates install under `specs/`; the pipeline,
  lite and gate-batch skills say when a lane worker runs them. `orchestrator: not configured` → one run per module,
  by hand.

- **`node scripts/worktree-sweep.mjs` (`features.worktreeSweep`, off by default).** Runs isolate concurrent writers
  in their own git worktrees, and nothing removed them after the merge, so dead checkouts piled up, each holding
  gitignored evidence a hand-typed recursive delete would destroy (and a delete through a `node_modules` junction
  empties the primary's). The sweep removes a worktree only when it is merged into `target`, clean including
  untracked files, unlocked, not `reserved`, inside the optional name `prefix`, idle for `idleHours`, named by no
  running process and held by no `holdCommand` (the project's own "something still needs it" check; a failing
  check holds, as does a process check that cannot run). It copies `backupDirs` out to
  `<logs>/backups/worktrees-<date>/` first, unlinks a `node_modules` link without entering it, runs plain
  `git worktree remove` (never `--force`), prunes, and keeps the branch. Dry run unless `--apply`. The full
  playbook's *Finish* gains item 8 and the gate batch's *Finish* a cleanup paragraph: whoever merges runs it;
  the run never removes its own worktree. `worktreeSweep: not configured` names the manual fallback.

- **Split module pipeline (`liteSplit`, experimental).** `build-module-lite` builds one module through the
  playbook's steps 0–3 and queues it; `build-module-lite-gate-batch` runs every later phase over up to `cap`
  queued modules, each audited against its own diff. `node scripts/gate-queue.mjs` stamps every finished phase
  with the sha it was proven at and re-opens it when that module's code moves; bookkeeping and docs-only paths
  come from the profile. Off by default (EXPERIMENTS.md §8).

### Fixed

- **Naming a protected path is not writing it.** The hook's code rule read the whole command, so read-only work
  was refused when it merely named a protected path next to a heredoc or an interpreter. Two examples are notes
  appended with `cat >> notes.md <<'EOF'`, and a commit message on stdin (`git commit -F - <<'EOF'`). The rule now
  leaves out two things, and only these:
  - the body of a DATA heredoc: its delimiter is quoted or nothing in it expands, and it is consumed by
    `cat >[>] FILE` or `git commit|tag -F -`, alone in its pipeline;
  - a pipeline made only of read-only verbs, with no redirect and no option that writes.
  A `cat` body is still read whenever anything in the command could run the file it wrote: an interpreter, a
  shell, `source`, `.`, `xargs`, `eval`, `iex`, `Start-Process`, or a PowerShell `&` call. Write targets are still
  judged, by spelling and by where they land. Link creation and the cd-into rule still read the whole command.
  The PowerShell tool keeps the whole-text reading. Anything the lexer does not understand also falls back to the
  whole text, so it fails closed. The code rule now also refuses a protected spelling anywhere in the code's text,
  for example an assignment `P=src/core/x`, not only as a separate operand.

- **Claims check: a bare-number `expect` must be a whole output line.** Unanchored, `"1"` matched any digit in
  the output, including a date inside a "No such file or directory" error for a vanished evidence log, or the
  "1" in "10", so a dead claim passed. A number-only `expect` is now anchored to a full line; any other `expect`
  is unchanged.
- **Tier runner warns when the running Node is not the one `.nvmrc` declares** (exact `x.y.z` only), since CI runs
  that one and a local result on another Node may not reproduce there. Warning only; exit unchanged.

- **Parallel seats clobbering the board.** The playbook makes `<boards>/<key>.md` the one progress
  surface but gave no rule for two seats writing it at once. A row flip is a read-modify-write of
  the whole file, so concurrently dispatched seats overwrite each other — observed in an adopting
  project, where two parallel FIX lanes welded three stray status cells onto line 1 of the board and
  both lanes noticed and repaired it independently. Added *One writer at a time* to
  `skills/build-module-pipeline.md` and `adapters/claude-code.md`, and cross-referenced it from the
  narrow-FIX-lane step: when more than one seat is dispatched at once, the orchestrator becomes the
  board's only writer and seats report row outcomes instead. Sequential dispatches are unaffected —
  the rule is about concurrency, not trust.

## [0.13.2] — 2026-09-13

### Added

- **`verify` fails on a ledger left at a default path that §16 moved.** Fixing the writer does not find
  what the writer already wrote: a repo that ran the buggy upgrade still holds the blank twin, and every
  checker reads §16, so all of them pass over it in silence — which is the entire failure. The check names
  each surviving file, the §16 key that moved it, and what to do (move any content into the §16 copy, then
  delete). It looks only for the kit's own filenames, and only for a ledger §16 actually moved, so a
  project with an unrelated `tasks/` directory and a default install are both untouched — a test asserts
  the default install is not accused.

### Fixed

- **The installer honours §16 `paths` — it was the last reader that did not.** An adopter who keeps
  project history elsewhere moves the ledgers and records the move in §16; `verify`, `check-ledgers`
  and the board tooling all followed, but `unpack` kept copying to its own defaults. Because
  copy-if-absent asks the DEFAULT destination whether it exists, and at a §16 install it never does,
  the documented upgrade path — re-run the CLI — re-created a blank board directory, a blank
  `DEFERRED_TASKS.md` and a blank `DECISIONS.md` at the repo root beside the real ones. Nothing
  mechanical objected: the checkers read §16 and stayed green while a person, a search or a later
  script reaching for the root file found an empty ledger wearing the kit's own header, which reads
  as "nothing decided" with the authority of a real file. The board rules, the session-board
  template, the registry and the decision log now install at `paths.boards` / `paths.registry` /
  `paths.decisions`; with no profile the defaults are unchanged. The brief template is not a ledger
  and stays at `specs/`. Dogfood tests assert both the first install and the re-run; their red twin
  reverts the installer and shows all three files back at the root.
- **The pointer block no longer names ledger paths it cannot know.** The agent-instruction block the
  installer writes told every agent that boards live in `tasks/` and deferrals in
  `DEFERRED_TASKS.md`, and it is written once and never rewritten — so at a §16 install it named the
  wrong homes for the life of the repo. It now points at §16 `paths` instead, which cannot go stale.
- **Profile §11 no longer contradicts §16.** The template's human-readable ledger list hardcoded the
  same two defaults next to the settings block that makes them configurable; it now asks for the §16
  values, with a line saying the two must match.
- **The no-Node fallbacks install the CLI's ledger set, and cannot plant a twin.** `scripts/unpack.sh`
  and `unpack.ps1` had no test in the suite and had drifted: neither ever learned to install
  `DECISIONS.md` or the session-board template, so a no-Node adopter received a smaller kit than a Node
  one and nothing said so. They also cannot read §16 — `/bin/sh` has no guaranteed JSON parser — so at a
  moved install a re-run copied blank ledgers to the defaults. Rather than pretend to parse the profile,
  they now treat the ledgers as first-install-only: a profile already present means the ledgers already
  exist, so copying again could only duplicate. They skip the ledgers there, name the CLI, and still
  install everything else, so a re-run remains a valid repair. Tested both ways, skipped where there is
  no POSIX sh.

### Verified, not changed

- Every other §16 path consumer was already correct — `board-check-all`, `board-render`, `board-watch`,
  the render hook, `fix-rate`, `ledger-row`, `claims-check`, `handoff-pack`, `handoff-check`,
  `mutation-step` and `line-citations-check` resolve `boards`, `registry`, `decisions`, `handoffs` and
  `logs` from the profile. The installer was the last blind reader; a sweep confirmed it rather than
  assuming it.

## [0.13.1] — 2026-09-12

Two upstream fixes (released there as 0.12.2 and 0.12.3) merged into this line, which branched at
0.12.1 and never carried them. Renumbered rather than back-inserted: in this line they follow
0.13.0, and a changelog that says otherwise is a changelog nobody can date a bug against.

### Fixed

- **The kit runs under a host whose `package.json` says `"type": "module"`.** Node decides how to load a
  `.js` file from the nearest `package.json`, so in such a host `cli.js` and every hook were loaded as ES
  modules and threw on their first `require()`. For a `PreToolUse` guard that is a guard that crashes and
  lets the tool call through — the failure this kit exists to prevent, and one its own suite could not see
  because it ran in a CommonJS host. `builder/package.json` now pins the kit to CommonJS, and the five hooks
  ship as `.cjs` so the copies installed into the host stay CommonJS wherever they land. A dogfood test
  unpacks into an ESM host and runs every installed hook; its red twin deletes the package.json and shows the
  `require is not defined` failure. The settings snippets in `adapters/claude-code.md` name the `.cjs` files,
  and so does every other live pointer — including `hooks/protected-paths-precommit.sh`, which the upstream
  sweep missed. The one `.js` name left standing is in this file's own history, where it was true.
- **`verify` and `check-ledgers` read the ledger paths from §16.** Both looked at the installer's defaults
  (`tasks/`, `DEFERRED_TASKS.md`) whatever `paths.boards` and `paths.registry` said, so an adopter who moved
  the ledgers as the profile allows failed `verify` — and `check-ledgers` looped over a directory that was no
  longer there and printed PASS over nothing. Each now reads §16 (defaults unchanged with no profile), and
  `check-ledgers` fails with `LG-0` when the boards directory is missing or holds no board, naming the path it
  looked in: an empty input set is not a pass. Its `LG-3` message names the configured registry too. The report
  prints forward-slash paths on every host, since the path is what a person cites. Note the ordering this
  imposes: wire `check-ledgers` into CI once the first board exists, not before.
- **Ledger columns are resolved by header name, and a row that does not match its header is refused (LG-6).**
  Every rule read a fixed position — status at index 3, evidence at index 4 — so a ledger whose rows carry one
  column fewer than their header did not fail that read: it passed it, against the wrong cell. On a real board
  whose `FIX-*` rows omitted the `Cites` cell the gate reported hundreds of "status not in vocabulary"
  violations quoting the evidence prose, while the statuses themselves were never examined. `parseTables()`
  keeps each header with its rows and `columnsOf()` finds id, status and evidence by name, so a column inserted
  before Status moves nothing; a table with no id-and-status header pair is not a ledger table and is skipped,
  as the old id-shaped row filter skipped a board’s phase table. LG-6 names both cell counts and the header,
  and the row is not read — a missing cell or an unescaped `|` in prose is a board defect, not a status.
- **A status cell is read for the term it claims, not for its typography.**
  People write ledgers in markdown, for people: `**DONE**`, `DONE 2026-09-03`, `**DONE (2026-08-26)** — CP3 B4`.
  All three claim DONE and an exact-match gate failed all three. On one repo’s ledgers that was 146 findings of
  which 127 were emphasis and annotation — and a gate that fails on bold teaches its readers to skip it, so the
  nineteen that were REAL (`OPEN`, `BUILT`, `CLOSED — by observation`, `needs-ruling`) went unread with the rest.
  Emphasis is now stripped wherever it appears and the cell must BEGIN with a vocabulary term, the remainder
  starting at a separator; the longest term wins, so `IN-PROGRESS` and `NOW UNBLOCKED` survive. `DONEISH` and
  `CLOSED — by observation` still fail. The evidence rule follows the claim, which is the half that bites: a row
  whose markup used to fail LG-2 now resolves to DONE and its missing evidence becomes the finding.
- **An escaped pipe is a literal, not a cell boundary.**
  Markdown spells a literal `|` inside a table as `|`, which is how a row quoting a command
  (`grep -iE "clock|date"`) is written. The parser split on every pipe, turning one cell into three and
  reporting the row as ragged — 62 of one repo’s 80 LG-6 findings were this, and the rows were fine. The
  split now honours the escape and the cell text has it removed, so a rule reads what a person sees.
- **The board tooling reads `paths.boards` from §16, and a nested boards directory keeps its root.**
  The same assumption was in four more readers. `board-check-all` walked `tasks/` and crashed with `ENOENT`
  once the boards had moved; `board-render <key>` resolved a bare key against `tasks/`; `board-watch` and the
  `board-render.cjs` hook swept `tasks/`. Deeper than the path: `board-render` and `board-freshness` took a
  board's **grandparent** as the repo root — true only in the installer's default layout — so a board nested
  two levels down looked for its run log and its profile in the wrong place, found neither, and the freshness
  gate reported *not applicable*: a stale page passed. One `profile.rootOf(dir)` now walks up to the nearest
  ancestor holding `PIPELINE_PROFILE.md` or `.pipeline/` (the grandparent stands in when nothing marks a root,
  so a fixture in a bare temp directory behaves as before), and every board reader uses it. `board-check-all`
  fails with the path it looked in when the directory is missing. Dogfood tests move the boards two levels
  down and drive all four.

## [0.13.0] — 2026-09-11

### Every rule the pack stated without a command now has one

The pack wrote down rules it shipped nothing to hold: the board's `Cites` column with no resolver, a
"seam with no motor" invariant class asking for "the mechanical check + its allowlist" with none
shipped, a line-count gate on the instruction file named in `tooling/PORTING.md` with no gate, a
"never re-baseline to green" rule beside a `--write-baseline` that absorbed every new finding in one
motion, and two experiments whose measurement was prose. This release ships the command for each —
every one ported as a mechanism from the source project, with everything project-specific moved into
§16, and every one `off` (or experimental) until an adopter says what their project has.

### Added

- **`citations-check`** (`features.citations`) — every board `Cites` id in a declared scheme must
  resolve to its source (`{ csv, column }` · `{ dir, filePattern }` · `{ files, idPattern }`); prose
  is not-evaluable, never failed. A scheme whose source yields zero ids fails (the positive control),
  and so do boards with no `Cites` column at all. Playbook: P1, right after the board is created.
- **`line-citations-check`** (`features.lineCitations`) — a catalogue cited by line number instead of
  by key. Positive control first; an optional shrink-only roster for a backlog being swept (a dead
  entry fails, and so does a `total` above the count); `--stale` measures cited vs actual lines.
  Playbook: end of P2 and P5.
- **`wiring-check`** (`features.wiring`) — declared seams with nothing on the other end, inventoried by
  per-kind `declare` / `join` patterns; an allow file for seams a person rules latent (reason and
  citation required, dead waivers fail); zero inventory or a mandatory kind with no seams fails.
  `examples/wiring/` holds the kinds for a TypeScript dependency-injection service. Playbook: end of P2.
- **`instruction-budget`** (`features.instructionBudget`) — the agent instruction files stay under
  `maxLines`; a missing listed file fails. Playbook: close-out.
- **`decision-index`** (`features.decisionIndex`) — the index of decision ids derived from their
  anchors (headings, decision-log rows); `--check` fails on a stale index, an id cited but never
  anchored, or one anchored twice. Playbook: close-out.
- **`ratchet-refresh`** (`features.ratchets`) — shrink-only gap lists moved by measurement only: a
  newly measured item is refused, a covered one drained, and the list and its ceiling live in one
  file and move together. Playbook: after the behavioural run.
- **`examples/jest-tier-runner/instruction-trailer-check.mjs`** — the CI entry for the shipped
  `instruction-trailer.cjs`.
- **Experimental instruments ship** — `tooling/experimental/graph-trial-report.mjs` (the graph-trial
  measurement from the harness's transcripts, claimed vs counted side by side, the control group
  flagged) and `tooling/experimental/persona-gen.mjs` (role profiles generated from a permission
  catalogue; `--check` holds the generated half to the catalogue and every drafted bullet to
  `citationPattern`). `features.graphTrial` gains `seats` + `callPattern`; `features.personas` gains
  the catalogue keys.
- **The knowledge-index example meets the whole contract** — `tooling/optional/sync.py --check`
  (facts line, exits `0/3/4/10/11/12`), `autosync.py` (one entry for every trigger: lock with
  stale-holder reclaim, embed only within `INDEX_AUTO_LIMIT_KB` and only through `INDEX_EMBED_COMMAND`
  — no model CLI assumed — status file, exit `20` on a held lock), and `session-sync-hook.js` (the
  Claude Code session-start trigger, copied never armed). `sync-hook.sh` now runs `autosync.py` on
  the branches in `BASE_BRANCHES`. New env vars: `INDEX_ROOT`, `INDEX_OUT_DIR`, `INDEX_AUTO_LIMIT_KB`,
  `INDEX_EMBED_COMMAND`, `INDEX_PENDING_FILE`, `INDEX_SYNC_SKIP`, `INDEX_STALE_LOCK_SECONDS`,
  `INDEX_PYTHON`, `INDEX_AUTOSYNC_SCRIPT`.
- **`repo-audit` ships its synthesis seat and its Claude Code fan-out** —
  `skills-extra/repo-audit/agents/repo-auditor.md` and `audit-workflow.js` (launched only on explicit
  opt-in; every project value in `args`). The sweep gains the invariant lens.

### Changed

- **`contract-oracle` baselines are shrink-only.** A plain `--write-baseline` prunes resolved entries
  and refuses while any new finding exists; `--accept "<key>"` carries one by name; `--initial`
  records everything only when no baseline exists yet. **Upgrading:** a script or CI step that called
  `--write-baseline` to absorb new drift now exits 1 — name the keys, or use `--initial` on a first
  baseline.
- **`unpack` installs personas that ship inside an extra** (`skills-extra/<name>/agents/*.md`) the way
  it installs `agents/*.md`; `--no-extras` skips them.
- **Settings validation** checks the new list shapes at load (schemes, kinds, lists; unique names; the
  wiring kind's `scope`, `optional` and `detail`), so `features.mjs` never reports a profile valid
  that a script would reject mid-run.
- **Playbook** gains the `not configured` branch for each new check; `DISCOVERY.md` gains a row per
  feature; `EXPERIMENTS.md` §2 and §4 describe the instruments that now ship; the claude-code, codex
  and generic adapters describe the session-start trigger.

## [0.12.1] — 2026-09-11

### Fixed

- **A spend total with unmeasured seats now says it is a floor.** The live board summed only the seats it
  could measure and printed that sum as the run's spend, beneath rows showing an em-dash — an incomplete
  figure that read as complete. The run summary, the agents footer and the `--json` run document now print
  `≥ $x · n seats unmeasured`, and the footer's wall-clock and token sums carry `≥` too. A fully measured
  run is unchanged.
- **A section too large before its first row is refused with the true reason.** `page-docs` blamed the
  first row when a section's title, subtitle and columns alone exceeded the per-document cap; it now names
  the envelope, with or without rows, and still never drops the section.

## [0.12.0] — 2026-09-11

### The pipeline gains its instruments and its script checks — and every one of them is optional and says so

This release ports a round of improvements proven in the source project, as **mechanisms**, with everything project-
or stack-specific moved into `PIPELINE_PROFILE.md` or an adapter. Five further ideas ship as **experiments** and two
as **unmeasured defaults** — `EXPERIMENTS.md` names the measurement that promotes or removes each. Nothing in this
release assumes a language, a contract format, a permission catalogue, a knowledge index or a mutation tool: a
project without one gets a working pipeline, and the missing feature prints `<feature>: not configured` instead of
crashing or passing.

**The pack now lives in its own repository** and is released as an archive (`git -C builder archive …`, see
`UNPACK.md`). Receive releases as archives; a working copy with a `.git` inside belongs to the pack's maintainers.

### Added

- **Settings — `PIPELINE_PROFILE.md` §16.** One ` ```json pipeline-settings ` block: commands (with `{tier}`), paths,
  models, protected globs, and 21 features each in a declared state (`on` · `off` · `unmeasured` · `experimental-off`
  · `experimental-on`). `scripts/lib/profile.cjs` validates it — a feature switched on without its required keys is an
  error, never a silent skip, and a misspelt feature name is an error. `node scripts/features.mjs` and
  `node builder/cli.js features` print every state; `cli.js verify` refuses an invalid block.
- **Checks that catch record-class defects before review.** `claims-check` (re-runs counts, anchors `file:line`
  citations, refuses retracted phrases and ownerless "owed" notes) at the end of P2 and P5; `output-check` for the plan
  (sections and table headers from the profile, optional catalogue oracle), the auditors' findings JSON and the
  reviewer's review file (`skills/references/review-template.md`); `handoff-pack` + `handoff-check` — P7 cannot close
  without one handoff file per run, sections §A–§F, each with a `RESPONSE REQUIRED` line.
- **Instruments.** Per-seat cost read from each seat's own transcript, background dispatches included, with the
  orchestrator's own turns scoped to the run (Claude Code; other harnesses render em-dashes); a versioned rate table
  with both cache-write TTLs; `orchestrator-check` (warns when a session is not on the declared orchestrator model);
  `cost-window`, `seat-peaks`, `fix-rate`.
- **Optional checks behind interfaces.** `contract-oracle` with an OpenAPI 3 adapter (`oracles/openapi3.cjs`) judging
  served status codes, query parameters and error-code families against a baseline; `rules-module`, a structural-rules
  runner interface keyed without line numbers (ast-grep TypeScript rules under `examples/`, not a default set);
  `mutation-step`, non-blocking, reading the mutation-testing-report schema (Stryker named as one example);
  `index-check`, the knowledge-index freshness exit-code contract behind the P1 gate.
- **Row readers.** `ledger-row` prints one registry or board row with its section and real header, so seats never read
  a whole ledger.
- **Board tooling.** `## Todo`, `## Definition of Done` and `## Modules & endpoints` sections; a `decision` run-log
  event; `board-render --json` writes one document per section, split and never truncated; the declared orchestrator
  model is read from the profile.
- **Claude Code hooks** (`hooks/claude-code/`, copied by the installer and never armed): an output cap for the
  orchestrator's shell results that never drops an error line, a registry read guard, and a reviewer guard that holds
  the reviewer to its one review file.
- **The pack tests itself.** `node builder/tests/run.mjs` — node:test over synthetic fixtures, no project needed —
  including an adopter dogfood that unpacks the pack into a throwaway Python project with every optional feature off,
  and a prose self-test that holds the playbook, seats and adapters to the scripts the pack actually ships.
- **Experimental, opt-in with `unpack --experimental`:** the read-only live page and its keeper seat
  (`tooling/experimental/page-shell.*`, `agents/experimental/page-keeper.md`), script-driven runs, the graph-seat
  trial, role persona profiles, a builder on a mid-tier model with a strong advisor, and a blocking mutation threshold.

### Changed

- **Playbook.** Orchestrator model check before step 0; the index freshness gate at step 0 refuses the planner on an
  unrecorded non-zero exit; builder dispatched in batches of `features.builderBatch.rows` (default five — unmeasured)
  reading rows through `ledger-row`; the narrow FIX lane in the loop-back (unmeasured, judged by `fix-rate`); rule hits
  handed to the vuln-auditor, who must account for every line; **stop at `run.end`, one run per session**; the board
  file is the one progress surface — no harness to-do mirror; the handoff is a file, never a table in a chat report.
- **The "subagents cannot spawn subagents" premise is retracted.** Harnesses may nest; the pipeline caps it where it
  can (Claude Code: spawn depth 1), and the no-nested-run rule rests on run ↔ branch ↔ board ↔ version bump.
- **Seats.** The reviewer writes its own review file (neutral `writes:` field; Claude Code maps it to one guarded
  write); the four auditors return a findings JSON block; the tester moves to the strong tier; the docs seat carries
  `effort: low`; the planner holds to the fixed plan shape.
- **DESIGN.md** gains the principles behind this release — instruments before savings, scripts before reviewers, a
  figure in an instruction file is read from its source by a test, an instruction with no runnable command is
  decoration, every optional check is declared, one run per session, decide harness settings by replay, ship unproven
  ideas as experiments — and loses the source project's exact figures.
- **Adapters.** `claude-code.md` holds every Claude-Code-only step (hooks, spawn depth, cache TTL guidance, effort,
  transcript accounting, the live page, Workflow runs, the advisor); `codex.md` and `generic.md` say what each becomes
  without that harness, or that it is unavailable.
- **Run-economy scripts moved** from `tooling/` to `examples/jest-tier-runner/`: they are one jest implementation of
  the tier-runner interface, not the pack's runner for every stack.
- **Installer.** Installs every script and lib by walking `scripts/`, the oracle adapters, the playbook references and
  the Claude Code hooks; maps comma-listed capabilities and `writes:`; passes `effort:` through. **Node 18 or newer.**
- `board-progress.mjs` requires a board path (it used to fall back to a board file of the source project).

### Fixed

- `cli.js check-ledgers` read the **Cites** column as the status on the pack's own board format, so valid boards
  failed; it now reads Status, accepts `DONE <date>`, counts `IC-n` rows and skips `_*.md` templates.
- The no-Node unpack fallbacks missed libraries the renderer now needs.
- House references removed from templates, optional tooling and extra skills.

### Upgrading from 0.11

The installer is copy-if-absent, so it never overwrites an installed file. Unpack 0.12.0 into a clean directory with
the same `--tool`, diff it against your installed `.claude/` or `.builder/` and `scripts/`, and take what you want;
then add §16 to your `PIPELINE_PROFILE.md` (start from `PIPELINE_PROFILE.template.md`, switch on only what your project
has) and run `node builder/cli.js verify`.

## 2026-08-28 — status-and-next (generic port from the source repo)

- **`skills-extra/status-and-next/`** — the session-start planning pass: re-verify repo + tracker +
  deferred-registry state from scratch (trust nothing cached — the near-issued dead brief lesson),
  report deltas and owed status flips with ownership, then emit the single next unblocked item as a
  full module brief. Read-only except the report; flags-never-acts on irreversible items. Count
  tracker status columns by header index, chase every cited blocker to its current authority, and
  never sweep another party's dirty files into a commit.

## 2026-08-28 — the live run board (generic port from the source repo)

- **`scripts/board-render.mjs`** — renders a task board to one self-contained `tasks/<key>.html`:
  run header, ceiling, gates, findings, phases, rows, deferred, step timeline, files produced,
  per-seat accounting, and the raw markdown. No external asset of any kind, so it opens from
  `file://` offline; it reloads itself every 20 s and shows its own age.
- **`scripts/board-watch.mjs`** — watches `tasks/` and `.pipeline/`, re-renders only what the
  freshness check calls stale, sweeps on a timer as a backstop, and never fails a run. Started once
  per run by the orchestrator; **a coder flipping a row to `IN-PROGRESS` moves the page by itself**,
  which is the point — no new event, no new instruction for a seat to forget.
- **`scripts/lib/*.cjs`** — the six readers: board parser (reusing the one row vocabulary),
  append-only run log, transcript usage, pricing, freshness, row ids.
- **`board-check-all.mjs`** gains a second check: a rendered board older than its own run log fails
  the gate, exactly as a stale progress bar does. `--fix` re-renders. Both opt-ins are independent.
- Playbook + `tasks/README.md` template: the run-log event table, the one-writer rule, and the
  `ceiling` event — how a run says out loud that it will not reach what it set out to.
- **Accounting is not self-reported.** Model, wall clock and tokens per seat come from the harness's
  own dispatch records; an agent reporting its own cost is reporting a number nobody checked. A
  harness that keeps no such record yields em-dashes, and everything else still works. Absence
  renders as absence throughout — never `0`, never `$0.00`.

## 2026-08-26 — run economy + hardening (generic port from the source repo)

- Orchestrator playbook gains "Context & run discipline": digest-wrapped suite runs (never bare),
  selective-is-inner-loop-only, free-memory worker sizing note, `state.md` + compact-safe phase
  gates, the six-field dispatch header, findings-field validation, knowledge-index entry refresh.
- Profile: the test seat moves to the top model tier (first full verification; adversarial work).
- Tester brief: full-suite + digest-not-raw run discipline.
- **tooling/** added: the six generic run-economy scripts (run-tier, capacity, tier-lock, digest, affected, instruction-trailer) + PORTING.md naming the four localization knobs per file.
- **tooling/optional/** added: caveman token-saver hook (needs the user-level skill too) and the graphify auto-sync pair (needs the graphify tool) — shipped un-wired, with install notes.
- Deliberately NOT ported (source-repo-specific): graphify mechanics, the jest capacity governor
  and tier-lock scripts (adapters may copy them), the instruction fence hook, `DALIL_*` unlocks.

## [0.11.0] — 2026-08-25

### Added — phases 0.5, 3b, 4d and 6.5: the pipeline stops asking only one question

**Read this first, because it changes what the badge means.** Everything in 0.10.0 and earlier was
exported *after* it had survived real module builds. This release is not: the mechanisms below are
proven **in design** — each one is the direct answer to a measured failure in the source project —
but the four new phases have not yet run end to end there. Exported at the maintainer's explicit
call. Treat the shapes as sound and the ergonomics as version 1.

**The measurement they answer.** An estate with well over a thousand passing behavioural
assertions, a full operation × role permission matrix, dozens of integration suites and hundreds of
end-to-end tests — fully green — was hunted for one question none of those tiers asks, and returned
**dozens of findings, most confirmed live**. Every existing tier asked *"may actor X call operation Y, and does it return the
right code?"* **None asked whether the system was still coherent afterwards.** Two of the four worst
findings were not in the domain code at all.

- **Phase 4d — `invariant-auditor`** (9th persona, read-only, joins the existing parallel fan-out as
  a 4th dispatch in the same message). Walks a coherence taxonomy per aggregate. Ten seed classes:
  four tagged **universal** (reflexive · last-of-kind · seam-with-no-motor · absence-proof), six
  tagged **domain** and expected to resolve `N/A` outside a workflow-and-approvals system — profile
  §15 is where a project writes its own, because a class earns its place by having been paid for.
  Governing clause, worth copying into anything similar you build: **observe, do not rule.** A
  finding only where a ratified source *states* the control; everything else is `NEEDS-RULING` with
  observed behaviour and **no expectation attached**, because an auditor that supplies the missing
  expectation has become the author of the requirement it audits.
- **Phase 6.5 — behavioural gate.** The only phase that runs the **real application**; phases 1–6
  all read statically or test in-process, which is a second ceiling underneath the declaration one.
  Delta-scoped so it blocks on new failures without being hostage to estate-wide reds; disposable
  targets only; a recorded skip is CHANGES-REQUIRED, never an invisible pass.
- **Phase 3b — contract & effect drift.** Deterministic, seconds, zero model tokens. Catches the
  transition that silently stopped auditing. Re-baselining an oracle to green needs a registry row,
  never a silent hash bump.
- **Phase 0.5 — track selection.** FULL · ADDITIVE · PLATFORM · RULINGS · FIX · SOLO, so five
  natures of work stop sharing one shape. Any diff touching production source is FULL or ADDITIVE;
  a track escalates **up** mid-run and never down. Out-of-scope work becomes a `SPLIT` finding — a
  registry row plus a *proposed* separate run. **The pipeline never starts another pipeline**:
  subagents cannot spawn subagents, and a nested run has no answer to *whose board, whose registry
  rows, whose version bump* (a premise retracted in 0.12.0: harnesses may nest; the rule rests on
  run ↔ branch ↔ board).
- **Digest-first planning.** The planner authors the invariant candidates, the coder consumes them
  as `IC-n` board rows and never writes them, the tester covers them as adversarial stories,
  MERGE-READY requires each one covered-and-named or deferred. Three seats, so the author of the
  code is never the author of the questions about the code. In the source project many module digests existed
  while exactly **one** story pack did — that is what "optional" produces.
- **Triaged blockers** — `DECIDED-FROM-DOCS` (decide, record, continue) · `NEEDS-RULING` (proceed on
  a stated assumption) · `BLOCKING` (stop). Only the third halts a run. Most escalations in
  the source project were already answered by its own requirement register.
- **`DESIGN.md` §14 — the declaration ceiling**, the principle under all of it: every tier derived
  from a declaration inherits that declaration's blind spots, and no amount of extra assertions
  moves the ceiling. Buy a second question instead.
- **Persona and profile updates:** planner (digest, track confirmation, triage), coder (`IC-n`
  consume-never-author), tester (story coverage, observer-must-throw, per-run fixture salting),
  reviewer (four auditors, candidate coverage, behavioural-gate result). Profile **§14 is now
  required** where the app can be containerised — it is read by three phases — and **§15** is the
  project's own taxonomy.

### Added — board mechanics (proven, no evidence debt)

- **`scripts/board-progress.mjs` + `scripts/board-check-all.mjs` + `templates/session-board.md`** —
  a task board whose progress bar is *computed from the Status column*, never typed, plus a
  repo-wide freshness gate. It found a board reading **0% while sitting at 8 of 12 done** the first
  time it ran. A bar looks like an output even when it is an input.
- **`cli.js unpack` installs the board scripts and the session-board template**, and `verify` checks
  for them. Shipping the board *rules* without the scripts that enforce them leaves the rule resting
  on discipline, which is the thing this kit exists not to do.
- **`templates/task-board.md` aligned** with the mechanism: phase-status block, `progress:auto`
  markers, counted sections (`## P<n> —` phases / `## B<n> —` batches), a `Cites` column,
  IN-PROGRESS-before-work, opt-in/convert-on-touch, and the `_*.md` / `README.md` skip — without
  that last one the checker writes a fabricated bar into your documentation, which it did on its
  first run.
- **`DESIGN.md` §8** gains *a status summary is computed, never typed*, with the `Cites` corollary:
  an unchecked citation is just a more confident-looking invention.

## [0.10.0] — 2026-08-19

### Added — qa-audit Phase C: the layer a declaration-derived suite structurally cannot reach

Phases A1–A7 all derive their scenarios from a **declaration** — a requirement row, a permission
matrix, a state machine, an effect inventory. That is a ceiling, not an oversight: no derivation
reaches a case no declaration mentions. Two escapes proved it in production — an administrator
deactivated **his own account** (permission held, target existed, transition legal: a correct `200`
by every declared measure), and a duplicate unique field returned **500** while the pack asserted
`!is2xx`, which a 500 satisfies. Phase C is for that class.

- **Global transcript invariants** — a post-pass over EVERY call the run made, not the calls a test
  aimed at: nothing 5xx's, every 4xx carries the house error shape, no body leaks a hash, stack
  frame or session token. Deterministic, free, works on read-only targets, and it closes the
  duplicate-field-500 *class* rather than one field at a time.
- **`templates/invariant-registry.md`** — reflexive (caller == target) and system-safety (the last
  of something that cannot be recreated) cases, plus the discipline that keeps them honest: the
  auditor **observes**; an `unruled` entry is reported `NEEDS-RULING` and routed to a human, never
  asserted. Inventing the expectation makes the audit the author of the requirement it audits.
- **Hostile-input battery** — generated from the API schema, asserting only *shaped refusal, never
  crash*. No business outcome, so it stays pure generator code and covers every future module free.
- **`templates/module-digest.md`** — the semantic model of a bounded context, split by volatility:
  authored judgement frozen above a marker, derivable facts regenerated below it so they cannot rot.
  `covered` must name what covers it; staleness is a gate.
- **`templates/story-pack.md`** — the 7-axis adversarial taxonomy (wrong-actor · wrong-time ·
  reflexive · lifecycle · interleaving · cross-module · identity-abuse) as a completeness guard, and
  a mechanical ban on assert-by-absence-of-success in story files.
- **Seeded monkey walk** — random, stateful, replayable from one integer, asserting only the
  universal invariants because it has no model of any endpoint.
- **Profile §14** gains two seams that make the otherwise-generic Phase-C code portable:
  **Conventions** (API prefix, error shape and code pattern, statuses exempt from the shape rule,
  concurrency/idempotency headers, pagination contract) and **Disposable actors** (how to mint an
  actor a probe may destroy, and which capability can undo each destructive verb — if only the actor
  being destroyed holds it, that verb is terminal and belongs in the registry).

### Added — rules earned the hard way
- **An observer that cannot observe must THROW, not return empty.** A store probe that swallowed its
  connection error and returned "not found" made every negated assertion over it pass while
  observing nothing — hiding a critical session-revocation defect behind well over a thousand green assertions.
  *A negated assertion over an unobservable value is not a test.*
- **When a probe asserts absence, prove it could have observed presence.** Twice this pattern
  produced a *phantom guard*: a refusal that looked exactly like the protection under test but came
  from an unrelated gate, or from the probe's own malformed request. Positive controls, and
  "inconclusive" as a first-class outcome.
- **A pack must not assume an empty database.** Ephemeral targets make the assumption true and hide
  every violation of it.
- **Shift EVERY published port** in the disposable stack — one unshifted port takes down the whole
  bring-up.
- **The honesty boundary.** A green run means *"every declared behaviour held"*, never *"the system
  is sound"*. An invariant hunt on the source project found dozens of findings, most confirmed live, against
  a fully green suite; business invariants and infrastructure posture are not reachable from a route
  inventory, and the skill now says so.

### Rationale
The 0.9.0 kit could tell you what your suite did not *exercise*. It could not tell you what your
suite could not *express*. Phase C is that second gap, and its cheapest layer — global invariants —
is a few hundred lines that would have caught both production escapes on their first run.

## [0.9.0] — 2026-08-04

### Added — qa-audit: the real app, real infra, requirements as the oracle
- **`skills-extra/qa-audit/`** — pattern skill for an audit tier that runs the REAL application on
  real infrastructure with nothing stubbed, asserting what the business asked AND what it forbade,
  plus every declared side effect. Complements `e2e-harness` (contract oracle); build it second,
  since it reuses those scenarios through a second transport.
- **Profile §14** — the project-specific surface the skill reads: requirement source, what counts
  as a side effect in this stack, environments, redaction fields, artifacts and commands.
- **`templates/qa-targets.md`** — environment config shape, carrying the safety rule inline.
- **`templates/requirement-pack.md`** — the four-verb pack vocabulary (`assert` · `by-design` ·
  `gap` · `skipped`). Its absence is what makes a documented deferral surface as a false defect.
- **`cli.js check-targets`** — mechanical gate: a target whose DATASTORE is shared may not be
  destructive; an attached target must declare `shared` explicitly; credentials may not be
  embedded. Also fails when the skill is installed but no config exists — a silent pass there
  would leave the only rule that can take down a team environment unguarded.
- **Setup step 6b** fills §14 and writes the target config; **DISCOVERY** now marks environment
  rows `⚠ CONFIRM` and defaults to `shared: true` when unsure.
- **Adapter notes** for claude-code / codex / generic: probes and pack authoring fan out, the RUN
  never does — two runners against one environment corrupt each other's fixtures.

### Rationale
Proven on a production modular backend: hundreds of assertions over real HTTP surfaced that **a majority of
the declared audit actions fired in no scenario at all**. A green suite was implying coverage that did
not exist — which no contract-level oracle can detect, because a transition that silently stops
auditing changes no route, no schema and no permission key.

## [0.8.0] — 2026-08-03

### Added — harness-aware model & settings selection at setup
- **`cli.js unpack --models strong=<x>,mid=<y>`** — per-install tier→model override for
  native-format targets (baked into installed agent frontmatter); validated; defaults unchanged.
- **Profile §12 upgraded** from a static tier table to the per-harness record: tier→model per
  confirmed harness + "how a phase is launched at that model" + four harness settings (parallel
  audit dispatch · reasoning effort · permission/autonomy mode · tool-scoping enforcement).
  Tier→phase assignments stay fixed by the kit; only the model names are per-project.
- **Setup Phase 1 expanded (1a/1b/1c):** after target detection, the setup agent proposes the
  tier→model mapping by inspecting the USER'S harness config/subscription (never from the kit's
  memory — model line-ups go stale), plus the §12 settings; one batched confirmation; unpack
  runs with `--models`; non-native harnesses get their mapping written into §12 at discovery.

## [0.7.0] — 2026-08-03

### Changed — agent-agnostic pass (no harness is privileged)
- **Personas de-flavored:** all 8 agents now carry harness-neutral frontmatter —
  `capabilities: read-only|code|test-only|docs` + `tier: strong|mid` — instead of any specific
  harness's `tools`/`model` fields. Every harness consumes the same files as prompt text.
- **Adapter-side transform:** the CLI's claude-code target converts neutral frontmatter into
  Claude Code's native fields at install time (read-only → no edit tools; strong→opus,
  mid→sonnet). The kit source stays neutral; adapters adapt. (Script fallback copies untransformed
  — harness defaults apply.)
- Docs reframed: quick starts use `--tool <your-agent>`; Claude Code described as "one adapter
  among ten"; hardening steps in setup lead with the universal layer; new agent-agnostic badge.

### Added
- **`hooks/protected-paths-precommit.sh`** — universal, agent-agnostic protected-path guard
  (git pre-commit): rejects commits touching profile §4 paths regardless of which agent (or
  human) made the change; `BUILDER_UNLOCK=<tag>` grant supported. The backstop layer;
  harness-specific hooks merely intercept earlier. `hooks/README.md` rewritten as a two-layer
  enforcement matrix.

## [0.6.0] — 2026-08-03

### Added
- **`SETUP_PROMPT.md`** — single paste-into-agent bootstrap: drives the entire setup end-to-end
  (preflight → harness detection + one confirm question → CLI unpack → discovery → batched
  `⚠ CONFIRM` rulings → optional hardening offer → verify → planner dry-run → report). Solves the
  first-run chicken-and-egg: the prompt installs the skill.
- **`skills/setup-builder.md`** — the same procedure as an installed skill (4th core skill, all
  install paths updated): re-verify and **upgrade mode** (kit `CHANGELOG.md` diff, copy-if-absent
  re-run) for repos already onboarded.

- **`templates/developer-guide.md`** — generation template for a project-specific
  `DEVELOPER_GUIDE.md` (repo root): the team's 10-minute onboarding page, filled from the
  completed profile + setup state by setup Phase 7 (no-surviving-placeholder rule; diff-and-ask
  on regeneration in upgrade mode).

### Changed
- README quick start leads with the zero-thought path; CLI/scripts install the 4th skill;
  setup gains the guide-generation phase (old report phase is now Phase 8).

## [0.5.0] — 2026-08-03

### Added
- **`skills-extra/e2e-harness/`** — OpenAPI-driven full-API e2e pattern: contract-as-oracle
  scenario packs, per-operation drift gate (model regenerates only the delta), real-infra runs,
  deterministic-first cost model. Build playbook (Phase A) + operate loop (Phase B).
- **`skills-extra/repo-audit/`** — repo-wide read-only audit: gate baseline → per-module fan-out
  through the kit's three auditor personas → verify-before-accept → cross-module dedup +
  systemic-pattern extraction → one ranked report under `audits/`.
- **`skills-extra/adr/`** — house-format Architecture Decision Records: template, sequential
  numbering, Accepted-is-immutable + supersede flow, index + `DECISIONS.md` cross-linking,
  handoff-table integration for protected doc dirs.
- **`hooks/graphify-post-merge.sh`** — git post-merge hook: background incremental graphify
  re-extraction + `.needs_semantic_sync.json` marker for deferred semantic work; silent no-op
  until graphify is adopted. Manual enable (copy into `.git/hooks/`).
- **`CHANGELOG.md`** — this file.

### Changed
- `skills-extra/README.md` — table now covers all six utility skills + wiring notes.
- `hooks/README.md` — documents both hooks and the ledger-gate CLI command.

## [0.4.0] — 2026-08-03

### Added
- **`hooks/protected-paths.js`** — PreToolUse guardrail (Claude Code): blocks Edit/Write to
  `PIPELINE_PROFILE.md` §4 protected paths; `BUILDER_UNLOCK=<tag>` env grant for sanctioned
  platform work. CLI copies it; arming `settings.json` stays a deliberate human act.
- **`cli.js check-ledgers`** — five mechanical ledger gates, CI-ready exit codes:
  LG-1 unique registry ids · LG-2 in-vocabulary statuses · LG-3 `DEFERRED→id` must exist in the
  registry · LG-4 no unresolved `⚠ VERIFY` · LG-5 `DONE` requires named test evidence.
- **`templates/decision-log.md`** → installed as `DECISIONS.md`: append-only ADR-lite rulings
  index; pipeline close-out and USAGE stop-point C wired to it; planners cite `D-n` ids.

## [0.3.0] — 2026-08-03

### Added
- **`USAGE.md`** — human operator's runbook: the three stop points, phase-by-phase expectations,
  interruption/resumption, sub-module usage, troubleshooting table, cost pacing.

### Changed
- Docs modernized: shields badges + 10 Mermaid diagrams across `README` (pipeline map,
  quick-start strip), `DESIGN` (failure→mechanism map, firewall sequence, loop-back state,
  earn-DONE decision flow), `USAGE` (stop-point flow, board-row lifecycle), `UNPACK` (install
  flow), `DISCOVERY` (discovery loop). Personas and the profile template deliberately kept
  diagram-free (they load into agent context).

## [0.2.0] — 2026-08-03

### Added
- **`cli.js`** — zero-dependency Node unpacker: `unpack --tool <list|all>` across 10 harness
  targets (claude-code native; codex/opencode/generic → `AGENTS.md`; gemini → `GEMINI.md`;
  cursor → `.cursor/rules/*.mdc`; copilot; windsurf; cline; aider), marker-guarded pointer
  blocks, copy-if-absent safety, `--dry-run`, `targets`, `verify`.
- **`DISCOVERY.md`** — agent prompt that fills `PIPELINE_PROFILE.md` from the **target**
  project's own docs; undetectable decisions marked `⚠ CONFIRM` for one batched human answer.
- **`skills-extra/`** — bundled utilities: `caveman` (token-saver reply mode), `graphify`
  (repo → queryable knowledge graph; needs its Python package), `ledger-audit` (unearned-status
  audit, genericized). Installed by default; `--no-extras` to skip.

## [0.1.0] — 2026-08-03

### Added
- Initial extraction of the build-module-pipeline mechanism into a portable, project-agnostic
  kit: 8 generic persona agents (planner · builder · tester · standards/security/vuln auditors ·
  docs maintainer · reviewer), 3 workflow skills (pipeline orchestrator · scaffold ·
  readiness-check), ledger templates (module brief · task board · deferred registry),
  `PIPELINE_PROFILE.template.md` as the single per-project grounding file, `DESIGN.md`
  (12 principles + war stories), `UNPACK.md`, adapters (claude-code · codex · generic), and
  sh/ps1 fallback unpack scripts.
