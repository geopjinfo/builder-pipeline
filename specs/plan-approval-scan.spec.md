# Spec — plan-approval-scan: a stored plan approval and an opt-in scan of the install

Module: plan-approval-scan
Status: drafted under the standing OK of 28 December 2026 (George: "take my standing OK and proceed instruction so
nothing wait for me"); lane C4 of the 2.3.0 plan

> Two items of the version 3 plan (REQ-2076, REQ-2078; D217, D218). The plan approval amends
> `specs/pipeline-cost-2.spec.md` (REQ-2022, the foreground guard) and `specs/pipeline-smart-2.spec.md` (REQ-2060,
> the report gate). Maintainer-only; it does not ship.

## Intent

The peer survey of 28 December 2026 found that most peers hold a plan approval at prompt level: a person says "go"
in the chat and nothing records it. The kit's spec ratification already works as a file record. The same shape fits
the plan: a person approves `plan.md` once, the record carries the plan's hash, and a builder dispatch on the tracks
that plan first (FULL, ADDITIVE) is refused while the record is absent or the plan changed under it. The record is a
file, so a later reader, the report gate and a batch grader can all read it.

The same survey counted static scanners for agent skills. Their published detection varies by scanner and falls
under 10 percent against packed payloads. A scan on install is still worth one command when a person asks for it,
so `unpack --scan` runs the scanners a machine already has and prints their findings. It bundles none (zero
dependencies), blocks nothing by default (a blocking default would read as safety the scanners do not give) and
exits 1 only on request (`--scan=strict`).

## Scope

- In: `run plan-approve` (the record, the check) · `features.planApproval` (off) · the foreground guard's refusal
  of an unapproved builder dispatch · the report gate's reading of a missing record · the full skill and the
  ADDITIVE playbook · `unpack --scan` and `--scan=strict` on `unpack` and `upgrade` · UNPACK, README, FEATURES, USAGE,
  the adapter, hooks/README · D217, D218.
- Out: a prompt-level approval (D217) · a bundled scanner (D218) · a change to SMALL, MEDIUM, SOLO or FIX · a
  measurement batch (the unapproved-dispatch count and the seconds added per run are read on the next batch that
  runs with the key on; the detection figure on the seeded fixture set is read on a machine that has the scanners).

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/` and `hooks/claude-code/`.
- `features.planApproval` defaults to `off`; nothing changes with the key off (D216).
- Hooks are copied, never armed. The guard reads the record itself and loads no new kit script (hook trust is
  unchanged).
- The record is written only by `run plan-approve`; no seat and no hook writes it.
- `--scan` is never recorded in the lock; `upgrade` without the flag runs no scanner.
- The FIX and ADDITIVE playbooks stay under 10,240 bytes; the full skill under 420 lines (AM-29). The default install
  cap moves to 630,000 bytes (AM-36, one move for every 2.3.0 lane): the two hook readings add 8,353 bytes of code under
  `.claude/hooks/` that the session never loads, the other lanes add their files, and the prefix `prefix-check` measures
  is unchanged (the router and the pointer block are not touched).

## Actors

| Actor | Source |
|---|---|
| the approval command | scripts/plan-approve.mjs, scripts/lib/plan-approve.cjs |
| the foreground guard | hooks/claude-code/foreground-guard.cjs |
| the report gate | hooks/claude-code/report-gate.cjs |
| the orchestrator | skills/build-module-pipeline.md, skills/references/track-additive.md |
| the installer | cli.js (`unpack`, `upgrade`), cli/scan.cjs |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2076 | `run plan-approve <key> --by <name> [--plan <file>]` writes `<paths.runs>/<key>/plan-approval.json`: `{ approver, file, sha256, approvedAt, track }`, where `file` is the run's `plan.md`, else its `brief.md` (the brief is the plan on ADDITIVE), or the file `--plan` names, and `sha256` is the hash of its text with line endings normalised. `run plan-approve <key> --check` prints `PLAN-APPROVAL: approved by <name> (<file>, <time>)`, exit 0; `PLAN-APPROVAL: missing`, exit 1; `PLAN-APPROVAL: stale (<file> changed since <time>)`, exit 1; `planApproval: not configured`, exit 3 with the key off; a bad argument or no run folder exits 2. New §16 key `features.planApproval` (`state: "off"`, `tracks: ["FULL", "ADDITIVE"]`). With the key on, the foreground guard denies a `Task` or `Agent` dispatch of `module-builder` whose prompt carries `TRACK:` with one of `tracks`, while the run the dispatch names (`PLAN-PATH` or `BRIEF-PATH`, else the newest open run) has no approved record; the reason names the command and REQ-2076. The report gate, with the key on and the open run's `Track:` in `tracks`, requires a `Needs a human` row that names the plan approval when the record is missing or stale (first stop; the second stop passes as the header does). The full skill (Phase 1) and the ADDITIVE playbook say: check, stop for a person, `Needs a human` on `Human: none`, `planApproval: not configured` recorded and the run goes on. SMALL, MEDIUM, SOLO and FIX are not affected. | the approval command, the foreground guard, the report gate, the orchestrator | CLI, hook, text | survey item 2; D217 |
| REQ-2078 | `unpack --scan` and `upgrade --scan` run, after the install, every scanner the machine has: `claude plugin validate <dir> --json` on each installed skills directory when the `claude` CLI is on PATH, and `skillspector scan <dir> --recursive --no-llm --format json` when `skillspector` is. One row per finding: `scan: <scanner> — <severity> — <file> — <message>`, then `scan: <n> finding(s) from <k> scanner(s)`; a scanner that is not on PATH prints `scan: <scanner> not on PATH — not run`. Exit 0 whatever is found. `--scan=strict` exits 1 on any finding, and on no scanner run (a strict scan that ran nothing is not a pass). Any other value is a usage error. Without the flag nothing runs and nothing is printed; `--dry-run` runs no scanner; the lock does not record the flag. No scanner is bundled. UNPACK.md says what each scanner checks and the published limits of static skill scanning. | the installer | CLI | survey item 4; D218 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2076a | REQ-2076 | assert | a run folder with `plan.md`, the key on | `plan-approve k --by Dana` then `--check` | the record carries `approver`, `file` `plan.md`, a 64-hex `sha256`, `approvedAt`; the check prints `approved by Dana`, exit 0 |
| AC-2076b | REQ-2076 | assert | the same run; `plan.md` edited | `--check` | `PLAN-APPROVAL: stale`, exit 1; a run without a record prints `missing`, exit 1; a CRLF copy of the plan is not stale |
| AC-2076c | REQ-2076 | assert | a run folder with `brief.md` and no `plan.md`; the key off | `plan-approve k --by Dana`; `--check` | the record names `brief.md`; the check prints `planApproval: not configured`, exit 3; a missing run folder exits 2 |
| AC-2076d | REQ-2076 | assert | the key on, a run with an unapproved `plan.md` | the guard's `decide` on a `Task` with `subagent_type: module-builder` and `TRACK: FULL` naming the run | blocked, the reason names `plan-approve` and REQ-2076; the same prompt with `TRACK: SMALL` or `TRACK: FIX` passes; a `module-tester` dispatch passes; the approved record passes (and the flag is still pinned); the key off passes |
| AC-2076e | REQ-2076 | assert | the gate on, a run folder with `state.md` `Track: ADDITIVE` and `brief.md`, no record | `decide` with the header and no row | blocked, the reason names the plan approval; a message with `Needs a human: plan approval …` passes; a `Track: FIX` run passes; `stop_hook_active` passes; the key off passes |
| AC-2076f | REQ-2076 | assert | the registry, the template, the texts | read | `planApproval` defaults `off` with `tracks`; the template carries the key; the full skill and the ADDITIVE playbook name `plan-approve` and `planApproval: not configured`; `tool-groups` lists the script and its library under `pipeline`; FEATURES, USAGE, hooks/README and the adapter name it |
| AC-2078a | REQ-2078 | assert | fake `claude` and `skillspector` executables first on PATH, one finding each | `unpack --tool claude-code --scan` | one row per finding, the summary counts 2 from 2 scanners, exit 0; the lock has no `scan` field |
| AC-2078b | REQ-2078 | assert | the same PATH | `unpack --tool claude-code --scan=strict` | exit 1, the rows printed; `--scan=loud` is a usage error, exit 2 |
| AC-2078c | REQ-2078 | assert | a PATH with neither executable | `--scan` prints two `not on PATH` lines, exit 0; `--scan=strict` exits 1 with `no scanner ran`; without the flag nothing about a scan is printed |
| AC-2078d | REQ-2078 | assert | the scanner library | `parse` on a `claude plugin validate --json` report and on a SkillSpector JSON report | one finding per error, warning and issue with its file and message; a report that is not JSON gives one finding per non-empty stderr/stdout line when the exit code was 1 |
| AC-2078e | REQ-2078 | assert | UNPACK.md, README.md, FEATURES.md | read | the flag, the two scanners, "advisory" and the limits paragraph are there |

## Expected effect and measurement

| Change | Expected | Pass line |
|---|---|---|
| REQ-2076 | no builder dispatch on FULL or ADDITIVE without a record, with the key on | unapproved dispatches 0 of n on the next batch that runs with the key on; the seconds the stop adds per run are recorded, no bar |
| REQ-2078 | the scanners a machine has run on the install | detection on `tests/fixtures/skill-scan/` (ten seeded skill files, eight with one planted pattern each, two clean) recorded when a machine with both scanners runs them; the kit quotes the scanners' own figures and claims none |

## API contract

No API contract. One new file per run folder, `plan-approval.json`, written by the approval command only.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-34 | pipeline-cost-2 REQ-2022, the foreground guard's readings | one more reading: with `features.planApproval` on, an unapproved builder dispatch on an approval track is denied | D217 |
| AM-35 | pipeline-smart-2 REQ-2060, the report gate's readings | one more reading: a missing or stale record on an approval track needs a `Needs a human` row | D217 |
| AM-36 | pipeline-smart-4 AM-29, "the default install under 600,000 bytes" | 630,000 bytes, one move for every 2.3.0 lane (plan thread ruling): main measured 599,225, the hook readings add 8,353 bytes of code the session never loads, the other lanes add theirs; the prefix is unchanged | D217 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why a file and a hash, not a line in state.md? | REQ-2076 | state.md is the orchestrator's file and it rewrites it; the record must survive the run's own writes and name the exact plan it approved. Answered 28 December 2026 (D217). |
| Q-2 | What does an unattended run (`Human: none`) do with the key on? | REQ-2076 | It cannot approve: the run ends at Phase 1 with a `Needs a human` row naming the plan approval, and a person approves and resumes. The key is for a checkout where a person is in the loop. Answered 28 December 2026. |
| Q-3 | Why does strict fail when no scanner ran? | REQ-2078 | A strict scan is asked for as a gate; a gate that ran nothing and passed is the "missing check reads as a pass" the kit refuses everywhere else. Answered 28 December 2026. |
