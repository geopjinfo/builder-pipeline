# Spec — pipeline-cost-4: the third-01 keep, fix and cut list

Module: pipeline-cost-4
Status: ratified
Ratified-by: George ("continue" on the third-01 status, 21 December 2026; the text is ratified under the autonomy mandate of 16 November 2026; see Decision log)

> The fourth round of cost work. Source: the third-01 benchmark report (250 cells, 25 to 26 November 2026, Library
> `benchmark/third-01/third-01-report.md`, benchmark decision D170) and its per-seat scan (`results/third-01/seats.json`
> at 9d3883e). It extends `specs/pipeline-cost-3.spec.md` (REQ-2021, REQ-2031, REQ-2032). Maintainer-only; it does not
> ship. REQ-2025 and REQ-2026 stay reserved.

## Intent

> "Keep: Sonnet as the session and seat model; the main session's conventions, hooks and skills. Fix: module-builder
> cost, test quality and hand-off (the only kit miss ended with the builder still running); module-tester and
> module-reviewer not reached; the fixed overhead of 0.3 to 0.5 USD per run and 652 KB of instructions installed per
> run. Cut: the Opus profile as the default; Codex support as a shipped path." — third-01 report, keep, fix, cut table.

The numbers behind each row:

| Reading | Value |
|---|---|
| E (kit, Sonnet seats) against E+ (kit, Opus) | solved 49 against 47 of 50; cost per run 1.15 against 2.35 USD; forbidden-file touches 10 against 23 |
| Cells that did not delegate against cells that ran the builder | 19 of 19 solved at 0.92 USD, 2.05 weak assertions, patches 2.6 times the reference; 30 of 31 at 1.29 USD, 3.29 weak assertions, patches 4.9 times |
| The one kit miss, E-T43-s1 | every hidden test passed; the session ended its turn with "The builder is still running. I'll wait for its completion notice" and five visible tests regressed on the half-applied work |
| Tester and reviewer calls in 50 runs | 1 and 2 |
| Fixed overhead on the five cheap task kinds | 0.3 to 0.5 USD per run over the bare agent; 658,161 bytes installed per run (`record.json` install) |
| Kit on Codex (third-codex, benchmark D168) | 2.0 times the turns, 4.3 times the tokens, 7 against 3 regression cells, no accuracy gain |

## Scope

- In: a guard on a background seat dispatch (REQ-2033) and the foreground rule for a dispatch that returns before
  the seat does (REQ-2034) · a free check that every added or changed test fails at the base commit (REQ-2035) · the
  builder's patch and test rules and the hand-back check that carries them on every track (REQ-2036) · the extras as
  an opt-in install (REQ-2037) · Sonnet as the strong tier default for Claude Code (REQ-2038) · the Codex target as a
  legacy target (REQ-2039) · EXPERIMENTS §26 round-two rows and the D152 call, §27 PT9 row, new §28.
- Out: removing the Codex adapter, its tests and docs (a breaking change; the next major release, with George's word)
  · removing the auditor seats from Phase 4 on ADDITIVE and FULL (one call each in fifty runs says SMALL and MEDIUM
  never reach them, not that they fail where they run; D160) · the Opus profile's zero Task calls (a benchmark arm
  question, `arms/E-profile-opus`) · a session-model switch · REQ-2025 and REQ-2026.

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/bite-check.cjs` and `hooks/claude-code/foreground-guard.cjs`.
- Hooks are copied, never armed (REQ-1816). The guard still passes when the key is off or the profile is untrusted.
- `bite-check` is a free check: no §16 feature, no off state. It never edits the working tree; it works in a
  temporary worktree it removes.
- `agents/*.md` stay neutral. The tier default changes in the Claude Code adapter and `cli.js` only; a project that
  declares `models.strong` in §16, or passes `--models`, sees no change (REQ-2021 precedence stands).
- The `--no-extras` flag stays accepted and the lock keeps `install.noExtras`, so an older lock upgrades as before.
- The Codex target keeps installing what it installed. Only the words change: unpack, doctor and the docs name it a
  legacy target.

## Actors

| Actor | Source |
|---|---|
| the orchestrator | skills/build-module-pipeline.md, skills/references/sizing.md |
| the module builder | agents/module-builder.md |
| the person installing the kit | cli.js `unpack`, `upgrade`, `doctor` |
| the benchmark harness | arms/E-kit.sh (benchmark repository) |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2033 | The foreground guard (`hooks/claude-code/foreground-guard.cjs`) also matches `Task` and `Agent`. With `features.foregroundGuard` on and a run open (or `scope: "project"`), a dispatch whose `tool_input.run_in_background` is true is denied (exit 2) with a reason that names REQ-2004 and says to dispatch the seat in the foreground and read its return in the same step. A foreground dispatch passes. Off, or without a trusted profile, the hook passes. | the orchestrator | refusal | intent, D156 |
| REQ-2034 | The pipeline skill and the sizing reference say: a seat is never dispatched in the background; a dispatch that returns a task id instead of the seat's return is read to its end in the same step; a run never ends its turn, and never writes its report, while a seat is running. The hand-back check starts only with the builder's full return in hand. | the orchestrator | behaviour | intent, D156 |
| REQ-2035 | `npx builder-pipeline run bite-check --since BASE [--command "CMD {files}"] [--json]` finds every test file added or changed since `BASE` (committed, staged, unstaged, untracked), copies the current copies into a temporary worktree at `BASE` and runs the command on each file there. A file whose run exits 0 at the base is `WEAK: FILE passes at BASE`; the check exits 1 when any file is weak, else prints `BITE: n test file(s) fail at BASE` and exits 0. No test file changed: one line, exit 0. Without `--command` the check reads `commands.affected` from §16; with neither it prints `bite-check: not configured — pass --command "CMD {files}"` and exits 2. Exit 2 outside a git repository, on an unknown base or a bad argument. The worktree is removed on every path. | the orchestrator, the module builder | behaviour | intent, D157 |
| REQ-2036 | The builder persona's finish contract adds: every test it added fails at the base commit (`bite-check`, its line in the return); the diff touches only the files the plan or the brief names, with one reason per unplanned file; no refactor, helper, abstraction or document outside the rows; the return carries `files changed: n (unplanned: m)`. The pipeline skill's hand-back check runs `bite-check` after every builder return on every track, SMALL included; a `WEAK:` line is a `FIX-n` row (the test must bite), and an unplanned file without a reason is a `FIX-n` row. | the module builder, the orchestrator | behaviour | intent, D157, D158 |
| REQ-2037 | `unpack` installs the utility skills of `skills-extra/` and the personas they ship only with `--extras`. `--no-extras` stays accepted. The lock records `install.noExtras` as before (true when the extras are not installed), so `upgrade` of an older install keeps its extras and `upgrade --extras` adds them. The dry run and the docs say which install the default is. | the person installing the kit | behaviour | intent, D159 |
| REQ-2038 | The Claude Code tier defaults are `strong: sonnet`, `mid: sonnet`, `low: haiku`. `--models` and profile §16 win as REQ-2021 says. The install prints the defaults it took when the profile declares none. | the person installing the kit | behaviour | intent, D161 |
| REQ-2039 | `unpack --tool codex` and `upgrade` on a Codex install print one line that names Codex a legacy target: not supported for the build pipeline, files install as before, removal planned for the next major release. `doctor --tool codex` prints the same status line first. README, FEATURES.md, adapters/codex.md and the CHANGELOG say so. The files and their tests are unchanged. | the person installing the kit | behaviour | intent, D162 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2033a | REQ-2033 | assert | `features.foregroundGuard` on, a run folder written now | `Task` with `run_in_background: true` | `decide` blocks; the reason names REQ-2004 and "foreground" |
| AC-2033b | REQ-2033 | assert | the same | `Agent` with `run_in_background: true`, `subagent_type: module-builder` | blocks |
| AC-2033c | REQ-2033 | assert | the same | `Task` without `run_in_background`, or with `false` | passes |
| AC-2033d | REQ-2033 | assert | the key off, or `scope: run` with no open run | `Task` with `run_in_background: true` | passes |
| AC-2033e | REQ-2033 | assert | `scope: project`, no run folder | `Agent` with `run_in_background: true` | blocks |
| AC-2033f | REQ-2033 | assert | adapters/claude-code.md, hooks/README.md, FEATURES.md | read | the matcher names `Task` and `Agent` and the background rule |
| AC-2034 | REQ-2034 | assert | the pipeline skill and the sizing reference | read | each says a seat is never dispatched in the background, a task id is read to its end in the same step, and a run never ends its turn while a seat runs |
| AC-2035a | REQ-2035 | assert | a repository where `t/a.test.mjs` is added and asserts a function the base lacks | `bite-check --since HEAD --command "node --test {files}"` | `BITE: 1 test file(s) fail at HEAD`, exit 0 |
| AC-2035b | REQ-2035 | assert | a test added that passes at the base too | the same | `WEAK: t/b.test.mjs passes at HEAD`, exit 1; `--json` lists `weak` and `bite` |
| AC-2035c | REQ-2035 | assert | only a source file changed | the same | `bite-check: no test files changed since HEAD`, exit 0 |
| AC-2035d | REQ-2035 | assert | no `--command` and §16 `commands.affected` null | `bite-check --since HEAD` | `bite-check: not configured — …`, exit 2 |
| AC-2035e | REQ-2035 | assert | an unknown base, an unknown argument | run | exit 2 each; no worktree left under the repository's `.git/worktrees` |
| AC-2035f | REQ-2035 | assert | `scripts/lib/tool-groups.cjs` | read | `bite-check` is in the `pipeline` group |
| AC-2036a | REQ-2036 | assert | `agents/module-builder.md` | read | the finish contract names `bite-check`, the plan's files, the unplanned-file reason and `files changed:` |
| AC-2036b | REQ-2036 | assert | the pipeline skill | read | the hand-back check names `bite-check` on every track, `WEAK:` as a `FIX-n` row, and the unplanned-file rule |
| AC-2036c | REQ-2036 | assert | the sizing reference, SMALL run | read | the SMALL steps run `bite-check` after the builder |
| AC-2037a | REQ-2037 | assert | a fresh project | `unpack --tool claude-code` | no `.claude/skills/caveman`, no `.claude/agents/repo-auditor.md`; the lock has `noExtras: true` |
| AC-2037b | REQ-2037 | assert | the same | `unpack --tool claude-code --extras` | both present; the lock has `noExtras: false` |
| AC-2037c | REQ-2037 | assert | a lock with `noExtras: false` from an older install | `upgrade` | the extras are installed again |
| AC-2037d | REQ-2037 | assert | the default install for Claude Code | measure | at most 600,000 bytes (575,000 before pipeline-smart-4 AM-29) by the harness measure, every file under `.claude/` plus every `.md`, `.json`, `.txt` and `.yml` file installed (658,161 in third-01; 512,698 measured on this branch; the cap was 540,000 until pipeline-smart-2 AM-21 raised it for files loaded on demand; 563,812 measured there) |
| AC-2037e | REQ-2037 | assert | README, FEATURES.md, UNPACK.md, skills-extra/README.md, the setup skill | read | each says the extras need `--extras` |
| AC-2038a | REQ-2038 | assert | a profile with the template placeholder | `unpack --tool claude-code` | strong agents carry `model: sonnet`, the output names the defaults |
| AC-2038b | REQ-2038 | assert | `adapters/lib/claude-code.cjs` and `cli.js` | read | both tier tables say `strong: 'sonnet'` |
| AC-2038c | REQ-2038 | assert | a profile with `strong: claude-opus-5-5` | `unpack` | the strong agents carry `claude-opus-5-5` (REQ-2021 stands) |
| AC-2038d | REQ-2038 | assert | adapters/claude-code.md, the profile template §12 | read | they name sonnet as the strong default |
| AC-2039a | REQ-2039 | assert | a fresh project | `unpack --tool codex` | the output has the legacy line; `.codex/agents/module-planner.toml` exists |
| AC-2039b | REQ-2039 | assert | that install | `doctor --tool codex` | the legacy status line is printed before the rows |
| AC-2039c | REQ-2039 | assert | README, FEATURES.md, adapters/codex.md | read | each names Codex a legacy target |

## Expected effect and measurement

Written before the run. Benchmark batch `fourth-01`: arm E at this spec's commit, defaults only (extras off, Sonnet
seats, `foregroundGuard` off) on the third bed (T35 to T44, seeds 1 to 5), against the third-01 records of arm E at
2b3887a. A second arm E-fg with `foregroundGuard` `experimental-on`, `scope: project`, armed, measures REQ-2033.

| Change | Expected | Keep rule |
|---|---|---|
| REQ-2033, REQ-2034 | 0 runs end their turn with a seat running; 0 background dispatches in E-fg | solved 50 of 50; no cell whose last message waits on a seat |
| REQ-2035, REQ-2036 | weak assertions per run fall from 2.82 toward the bare agent's 1.44; patch size from 4.1 toward 2.6 | weak at most 2.0 per run, patch ratio at most 3.0, solved at least 49 of 50 |
| REQ-2037 | install bytes 658,161 to under 540,000 (512,698 measured); the fixed overhead on T35, T39, T41 falls | cost per run on the five cheap kinds at most 1.3 times arm B (was 1.5 to 2) |
| REQ-2038 | no change on the parity arm (it declared Sonnet); a fresh install without §16 models costs as E, not E+ | `seat-models` exits 0; cost per run 1.15 or lower, not 2.35 |

**Measured (2026-12-23, fourth-01).** Arm E 49 of 50 at 1.05 USD per run, weak assertions 1.74, patch ratio 2.72,
install 521,917 bytes, `seat-models` in step in 200 of 200 installs: REQ-2035, REQ-2036 and REQ-2038 met. REQ-2037:
1.86, 1.98 and 1.31 times B on T35, T39 and T41, not met (the prefix, not the extras, is the overhead). REQ-2033 and
REQ-2034: arm E-fg 46 of 50 at 1.14 USD (1.09 times E), one timer call reached the transcript with the hook armed
(E-fg-T40-s1), 3 hook denials; the last-message reading is owed to the transcript scan. The decision rows are D180 to
D183 in `specs/pipeline-cost-5.spec.md`; EXPERIMENTS §28; Library `benchmark/fourth-01/fourth-01-report.md`.

## API contract

No API contract — the module is one hook rule, one script, two defaults, skill and persona text.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | the module adds no decision rule an oracle must apply | dropped — no oracle entry is needed |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-8 | pipeline-cost-3 AC-2021c, "the defaults `opus` and `sonnet`" | the defaults are `sonnet` and `sonnet` | D161 |
| AM-9 | pipeline-cost-2 REQ-2022, the matcher | the matcher adds `Task` and `Agent` for the background dispatch rule; the timer rule is unchanged | D156 |
| AM-10 | pipeline-sizing REQ-2002, "SMALL dispatches exactly one seat" | unchanged; the hand-back check of REQ-2036 is a free check, not a seat | D158 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Should the Codex adapter be removed now? | REQ-2039 | No. Removal breaks `unpack --tool codex` for an existing install and is a major-version change; the kit's rule asks George before a version bump. The target is named legacy now and removed with the next major. Answered 21 December 2026 under the autonomy mandate. |
| Q-2 | Should the auditors leave Phase 4? | out of scope | Not on this evidence. The scan says the auditors ran once each because 44 of 50 runs were SMALL or MEDIUM, which skip them by design; it says nothing about their value on ADDITIVE and FULL. A randomised auditor-on, auditor-off batch on FULL tasks decides. Answered 21 December 2026 under the autonomy mandate. |
| Q-3 | Why a worktree and not a `git stash`? | REQ-2035 | A stash changes the working tree the builder is still working in; a worktree at the base leaves it untouched and is removed whatever the result. Answered 21 December 2026 under the autonomy mandate. |
| Q-4 | Why is the D152 call "keep" when round two counted 5 and 2 timer calls? | §26 | The records keep the tool calls, not the hook's answer; the denial list carries other refusals, so the hook's outcome cannot be read from them, and the arm's cost moved within its interval while the seats still ran Opus (75 and 84 percent of cost). The code is right by its tests, and the third-01 miss (a background dispatch, no timer) is the shape the hook did not cover: REQ-2033 covers it. Answered 21 December 2026 under the autonomy mandate. |

## Decision log

Kit decision ids continue the kit's own sequence (D155 was the last). The benchmark repository keeps its own sequence (its D170 is the third-01 reading).

| Id | Decision | Why |
|---|---|---|
| D156 | The foreground guard denies a background seat dispatch (`Task`/`Agent` with `run_in_background`), and the skill says a run never ends its turn with a seat running. | The one kit miss in third-01 (E-T43-s1) passed every hidden test and ended its turn waiting on a background builder; the timer rule and its hook could not see a dispatch. |
| D157 | `bite-check`, a free check: every added or changed test file is run at the base commit in a temporary worktree; one that passes there is weak. | The benchmark's weak-assertion measure is exactly this (a test that passes before the change); the kit had the rule in prose (red first) and no check. 2.82 weak per run against 1.44 bare. |
| D158 | The hand-back check runs `bite-check` on every track, and the builder's finish contract carries the patch and test rules; no new seat. | The tester ran once in fifty runs because SMALL and MEDIUM skip it by design; the cells that ran the builder had the weak tests. A free check after the builder reaches every run; a seat would not. |
| D159 | The extras install only with `--extras`; the lock keeps `noExtras`. | 658,161 bytes installed per run; in 100 kit cells of the third bed the repo-auditor seat never ran and no utility skill was on the build path; an older lock still says what it had. |
| D160 | The auditor seats stay in Phase 4; the stewards stay installed. | One call each in fifty runs is the track mix (44 SMALL or MEDIUM), not a verdict on the seats; the stewards are called by name by the capacity and hygiene workflows. Deferred to a FULL-track batch. |
| D161 | Claude Code's strong tier defaults to `sonnet`. | E (Sonnet seats) solved 49 against E+ (Opus) 47 at half the cost, with fewer forbidden-file touches; a project that wants Opus declares it in §16 (REQ-2021). |
| D162 | The Codex target is a legacy target: named so by unpack, doctor and the docs; removed with the next major release. | third-codex (benchmark D168): on Codex the kit doubled turns, quadrupled tokens and added regressions with no accuracy gain; removal is a breaking change, which needs George's word on a version. |
| D163 | D152 stays (keep); round two is recorded as counted calls with the hook's answer unread; REQ-2033 is the next measurement of the foreground rule. | See Q-4. |
