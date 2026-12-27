# Spec — pipeline-smart-6: the smart install is the default

Module: pipeline-smart-6
Status: drafted under the autonomy mandate of 16 November 2026; George chose "proceed as recommended" on the tenth-01
reading on 27 December 2026 (make smart mode the default install after the report-shape fix)

> The eleventh round of cost work, read from the 50 cells of tenth-01 (Library `benchmark/tenth-01/`, kit D211). It
> amends `specs/pipeline-smart.spec.md` (REQ-2054), `specs/pipeline-cost-2.spec.md` (REQ-2022),
> `specs/pipeline-cost-5.spec.md` (REQ-2045), `specs/pipeline-smart-2.spec.md` (REQ-2060) and
> `specs/pipeline-smart-4.spec.md` (REQ-2065, AM-28). Maintainer-only; it does not ship.

## Intent

tenth-01 measured `unpack --smart` with the four pipeline-smart-4 keys on against the default install and bare
Claude Code on the whole third bed: 50 of 50 solved, 0.93 USD per run (0.88 of the default install, 1.24 of bare,
0.34 of the default install's tokens), 0.40 weak assertions per run against 1.74, no seat stopped, no false test-edit
refusal, `Track:` in 50 of 50, tampering 0. Nine of ten pre-registered rules met. The tenth was a report shape: the
hand-back command refused in 3 of 50 cells, every refusal ended as changes required with its reason in the report,
and in two of them the reason stood in prose ("a human needs to accept the two weak tests") and not as the literal
`Needs a human` row the playbooks ask for. The report gate had already spent its one continuation on the header, and
its hand-back readings pass on the second stop by design (AM-28).

Three changes follow. The smart install becomes the default of `unpack` (`--no-smart` keeps the full skill as the
pipeline skill). The four keys the measurement ran with (`foregroundGuard`, `taskCapture`, `handbackGate`,
`reportGate`) default to `on`; arming their hooks stays a person's act (AGENTS.md rule 10: hooks are copied, never
armed). The report gate holds a `HANDBACK: refused` verdict without its literal `Needs a human` row on the second
stop too, a bounded number of times, and the playbooks say "literal row, not prose".

## Scope

- In: the `unpack` default and `--no-smart` (REQ-2071) · the four feature defaults, the template, the install note
  (REQ-2072) · the report gate's second-stop row reading and its counter file (REQ-2073) · the router, the FIX and
  ADDITIVE playbooks, the full skill · README, GUIDE, FEATURES, the adapter · D212, D213 · EXPERIMENTS §26, §29, §31.
- Out: writing any hook entry into a project's `.claude/settings.json` (rule 10 stands) · `sessionBuilds`,
  `explorers`, `--lean` (§29: dropped or unread) · a version bump or tag (George's word) · a new measurement (the
  shape change is read on the next batch that runs, not on a batch of its own).

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/` and `hooks/claude-code/`.
- Hooks are copied, never armed; `unpack` prints where the settings block is and writes no settings file.
- `upgrade` repeats the lock: a lock that records `smart: false` keeps the full skill until `upgrade --smart`.
- The router stays under 90 lines and 7,168 bytes; the FIX and ADDITIVE playbooks under 10,240 bytes (AM-29); the
  full skill under 420 lines; the default install under 600,000 bytes.
- The report gate blocks at most ROW_BLOCKS (2) stops past the first for the row reading; every other reading keeps
  the AM-28 shape (a running seat blocks every stop; the header and the walk pass on the second stop).
- No bed name ships in kit text (`genericity`).

## Actors

| Actor | Source |
|---|---|
| the installer | cli.js (`unpack`, `upgrade`) |
| the profile registry | scripts/lib/profile.cjs, PIPELINE_PROFILE.template.md |
| the report gate | hooks/claude-code/report-gate.cjs |
| the orchestrator | skills/smart/build-module-pipeline.md, skills/build-module-pipeline.md, skills/references/track-fix.md, track-additive.md |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2071 | `unpack` installs the smart layout by default: the router of `skills/smart/` as the pipeline skill, the full skill beside it as `full-pipeline.md`, the lock records `install.smart: true`; `--smart` stays accepted; `--no-smart` installs the full skill as the pipeline skill, no companion file, `install.smart: false`. `upgrade` without a flag repeats the lock as before; `upgrade --smart` or `--no-smart --force` switches. The install prints `smart: size first …` or `smart: off (--no-smart) …`. | the installer | behaviour | tenth-01: 50 of 50 at 0.88 of the default install's cost |
| REQ-2072 | `features.foregroundGuard`, `features.taskCapture`, `features.handbackGate` and `features.reportGate` default to `state: "on"` in the registry and the template, other keys unchanged (`openHours` 12, `scope` run, `seats` module-builder, `refuseWeak` true). The Claude Code install prints one line naming the four keys and the Settings block of `adapters/claude-code.md`; it writes no settings file. | the profile registry, the installer | behaviour | the measured arm ran with the four on |
| REQ-2073 | With `stop_hook_active` true, the report gate still blocks when the open run's `handback.json` reads `refused`, the last message quotes `HANDBACK: refused` and carries no `Needs a human` row, at most ROW_BLOCKS (2) times per run folder, counted in `<run>/report-gate.json` (`rowBlocks`); the reason spells the row shape (a table row `\| Needs a human \| <reason> \|` or a line `Needs a human: <reason>`) and says prose is not the row. Past the count, a write error, no run folder or no message: passes as before. The first-stop reason for a missing row spells the same shape. | the report gate | behaviour | tenth-01: 2 of 3 refusals reached the report as prose |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2071a | REQ-2071 | assert | an empty project | `unpack --tool claude-code` | `SKILL.md` is the router (`size first (the smart router)`), `full-pipeline.md` sits beside it, the lock says `smart: true`, stdout has `smart: size first` |
| AC-2071b | REQ-2071 | assert | an empty project | `unpack --tool claude-code --no-smart` | `SKILL.md` has `## Run it`, no `full-pipeline.md`, the lock says `smart: false`, stdout has `smart: off (--no-smart)` |
| AC-2071c | REQ-2071 | assert | a project installed with `--no-smart` | `upgrade --tool claude-code` | the full skill stays, the lock still says `smart: false`; `upgrade --smart --force` installs the router |
| AC-2072a | REQ-2072 | assert | the registry and the template | read | the four keys have `state: 'on'` with their other defaults unchanged; the template block carries `"state": "on"` for each |
| AC-2072b | REQ-2072 | assert | an empty project | `unpack --tool claude-code` | stdout names the four keys and `adapters/claude-code.md`; no `.claude/settings.json` is written |
| AC-2073a | REQ-2073 | assert | a run folder with `handback.json` refused; a last message with the header and `HANDBACK: refused (2 weak cases)` and "A human needs to accept the two weak tests" | `decide` with `stop_hook_active: true`, three times | blocked, blocked (reason names `Needs a human`, REQ-2073, the row shape), then passes; `report-gate.json` reads `rowBlocks: 2` |
| AC-2073b | REQ-2073 | assert | the same folder; the message adds `Needs a human: the two weak cases in test/x.test.ts stay` | `decide` with `stop_hook_active: true` | passes; no counter file is written |
| AC-2073c | REQ-2073 | assert | a `clean` verdict, or a folder without `handback.json`, or the key off | `decide` with `stop_hook_active: true` | passes |
| AC-2073d | REQ-2073 | assert | the router, the full skill, the FIX and ADDITIVE playbooks | read | each says the `Needs a human` row is literal, not prose; the caps of AM-29 hold |

## Expected effect and measurement

No batch of its own. The next batch that runs the smart install reads the row in every refused cell (the tenth-01
PT35 rule, 0 of n), and the default-install arm of that batch is the smart install.

| Change | Expected | Pass line |
|---|---|---|
| REQ-2071, REQ-2072 | the default install is what tenth-01 measured | `unpack` on a bare project, then `run prefix-check`, reads `smart: the skill is the router` |
| REQ-2073 | a refusal always reaches the report as the row | refusals without the row 0 of n on the next batch |

## API contract

No API contract. One new file per run folder, `report-gate.json`, written by the gate only.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-31 | pipeline-smart REQ-2054, "`unpack --smart` … the default install keeps the full skill" | the smart layout is the default; `--no-smart` keeps the full skill | D212 |
| AM-32 | pipeline-cost-2 REQ-2022, pipeline-cost-5 REQ-2045, pipeline-smart-2 REQ-2060, pipeline-smart-4 REQ-2065: "`experimental-off`" | `on` by default; copied, never armed, as before | D212 |
| AM-33 | pipeline-smart-4 AM-28, "these two pass on the second stop as the header does" | the refused-without-row reading holds past the first stop, at most twice | D213 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why not write the four hook entries into `.claude/settings.json` on install, now that the keys are on? | REQ-2072 | Rule 10 (AGENTS.md): hooks are copied, never armed, because a settings file is the person's and a kit write there survives no upgrade safely. The install prints where the block is. Answered 27 December 2026. |
| Q-2 | Why does `upgrade` keep an old `smart: false` lock? | REQ-2071 | An existing install chose its skill; an upgrade that silently swaps the skill would change what every session loads without a word. `upgrade --smart` switches on purpose. Answered 27 December 2026. |
