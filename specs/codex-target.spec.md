# Spec — codex-target: the Codex target stays, and the always-on figure

Module: codex-target
Status: drafted 28 December 2026 under the autonomy mandate of 16 November 2026; George decided on 28 December 2026
that the kit keeps the `codex` build target ("our goal is generic, not tied to Claude only") and gave a standing OK
to build the 2.3.0 plan in parallel lanes

> Lane C2 of the version 3 plan (the plan doc names it "Builder pipeline kit version 3 plan"; the release number is
> 2.3.0). It amends `specs/pipeline-cost-4.spec.md` (REQ-2039) and `specs/pipeline-cost-5.spec.md` (REQ-2040).
> Maintainer-only; it does not ship.

## Intent

The kit-on-Codex batch of November 2026 read 19 of 50 solved against 24 of 50 for bare Codex, at 2.0 times the turns
and 4.3 times the tokens, and REQ-2039 then named `codex` a legacy target with removal promised for the next major
release. The kit's goal is a tool-generic pipeline, so the target stays and the promise is withdrawn. What the
November batch measured was the full skill on a harness without the hooks that hold the Claude Code run in shape: no
foreground guard, no hand-back gate. The smart install has since replaced the full skill as the default (D212), and
the two rules the hooks hold are written down for the Codex session, which has no hook for them. The target is then
measured again, kit on Codex against bare Codex, on the public hard bed.

Separately, the peer survey of 28 December 2026 found that Claude Code now shows a per-plugin always-on token figure
and highlights anything over 2,000 tokens. `prefix-check` already measures the pointer block and the skill as one
`PREFIX:` figure. The two are different costs: the pointer block is read on every turn of every session, the skill
only when the skill triggers. The check prints them apart, and a test holds the pointer block under 2,000 tokens.

## Scope

- In: the legacy wording in `cli.js`, `cli/doctor.cjs`, README, FEATURES, UNPACK, CHANGELOG, EXPERIMENTS and
  `adapters/codex.md` (REQ-2074) · the two rules in the Codex pointer block and the adapter (REQ-2074) · Codex
  fixtures for `size-task` and `handback-check`, and `prefix-check` on a Codex install (REQ-2074) · the two figures
  of `prefix-check` and `--max-always-on-tokens` (REQ-2077) · D214 · AM-34, AM-35.
- Out: the Codex batch itself (the plan's phase 3; benchmark repository) · any change to the Codex renderer's agent
  shape · a hook for Codex (`.codex/hooks.json` is printed, never written, as before) · a version bump or tag.

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/`.
- `unpack --tool codex` installs the same files as before; the lock, the hooks and the renderer do not change.
- The `PREFIX:` line keeps its shape and meaning (session plus skill), so `--max-kb` and the §29 readings stand.
- No bed name ships in kit text (`genericity`).
- The router stays under 90 lines and 7,168 bytes (AM-29); the Codex pointer block is one block, written once.

## Actors

| Actor | Source |
|---|---|
| the installer | cli.js (`unpack`, `upgrade`, the pointer block), cli/doctor.cjs |
| the prefix check | scripts/prefix-check.mjs, scripts/lib/prefix-check.cjs |
| the sizer and the hand-back check | scripts/lib/size-task.cjs, scripts/lib/handback-check.cjs (unchanged; run on a Codex install) |
| the docs | README.md, FEATURES.md, USAGE.md, UNPACK.md, adapters/codex.md, CHANGELOG.md, EXPERIMENTS.md, DECISIONS.md |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2074 | The `codex` target is a native target, not a legacy one. `unpack --tool codex`, `upgrade` and `doctor --tool codex` print no legacy line and promise no removal; README, FEATURES, UNPACK, `adapters/codex.md`, CHANGELOG and EXPERIMENTS call `claude-code`, `codex` and `antigravity` the three native targets, and the earlier promise is marked withdrawn where it was made. The Codex pointer block (`AGENTS.md`) carries the foreground rule (every seat runs in the foreground; the session waits for it and never ends its turn while a seat runs) and the hand-back rule (after a builder returns, `handback-check` runs before its result is read; a refusal is not a pass) in its own words, because Codex has no hook for them; `adapters/codex.md` says what the four Claude Code hooks become there. On a Codex install the router, the FIX and ADDITIVE playbooks and `full-pipeline.md` are the same bytes as on Claude Code; `size-task` and `handback-check` return the same exit codes there; `prefix-check --tool codex` counts the `.codex/agents/*.toml` seats. | the installer, the sizer and the hand-back check, the prefix check, the docs | behaviour | George, 28 December 2026: the kit is tool-generic |
| REQ-2077 | `prefix-check` prints two figures apart from `PREFIX:`: `ALWAYS-ON: <bytes> bytes (~<tokens> tokens)` for the pointer block, read on every turn, and `ON-INVOKE: <bytes> bytes (~<tokens> tokens)` for the pipeline skill, read when the skill triggers. `--json` carries `alwaysOn` and `onInvoke` (`{ bytes, tokens }`). `--max-always-on-tokens N` exits 1 when the always-on figure is over N tokens, and `--max-kb` works as before. The default install's pointer block stays under 2,000 tokens, and a test pins it. README, FEATURES, USAGE and EXPERIMENTS §29 say which figure a comparison uses. | the prefix check, the docs | behaviour | peer survey of 28 December 2026: Claude Code shows the always-on figure per plugin and highlights 2,000 tokens |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2074a | REQ-2074 | assert | an empty project | `unpack --tool codex` | exit 0, `.codex/agents/module-planner.toml` exists, stdout has no `legacy target` and no `next major release` |
| AC-2074b | REQ-2074 | assert | a Codex install | `doctor --tool codex` | exit 0, stdout has no `legacy target` |
| AC-2074c | REQ-2074 | assert | README, FEATURES, UNPACK, `adapters/codex.md`, `cli.js`, `cli/doctor.cjs` | read | none calls `codex` a legacy target or promises its removal; README and `adapters/codex.md` name the three native targets; the CHANGELOG and EXPERIMENTS rows that made the promise say it is withdrawn (REQ-2074) |
| AC-2074d | REQ-2074 | assert | a Codex install | read `AGENTS.md` | the pointer block names the foreground rule (`foreground`, never ends its turn while a seat runs) and the hand-back rule (`handback-check`, a refusal is not a pass); one block |
| AC-2074e | REQ-2074 | assert | `adapters/codex.md` | read | the last table has a row for each of `foreground-guard`, `task-capture`, `handback-gate` and `report-gate` saying what it becomes on Codex |
| AC-2074f | REQ-2074 | assert | a Codex install and a Claude Code install of the same kit | read | `SKILL.md`, `full-pipeline.md`, `references/track-fix.md` and `references/track-additive.md` are byte-equal between `.agents/skills/build-module-pipeline/` and `.claude/skills/build-module-pipeline/` |
| AC-2074g | REQ-2074 | assert | a Codex install with the fixture briefs of `tests/fixtures/codex-pipeline/` | `size-task --brief` on each | the FIX brief exits 4 with `load: references/track-fix.md`; the ADDITIVE brief exits 1 with `load: references/track-additive.md`; the same codes as on a Claude Code install |
| AC-2074h | REQ-2074 | assert | a git repository with a Codex install, a biting test and a clean diff; then a weak test | `handback-check --since <base> --brief … --command …` | exit 0 and `HANDBACK: clean`; then exit 1 and `HANDBACK: refused`; the same codes as on a Claude Code install |
| AC-2074i | REQ-2074 | assert | a Codex install | `prefix-check --tool codex` | exit 0; the `seats` group lists at least 5 `.codex/agents/*.toml` files |
| AC-2077a | REQ-2077 | assert | a Claude Code install | `prefix-check` | stdout has `ALWAYS-ON: <n> bytes (~<t> tokens)` and `ON-INVOKE: <n> bytes (~<t> tokens)` before `PREFIX:`; always-on equals the `session` group, on-invoke the `skill` group, and their sum is `PREFIX:` |
| AC-2077b | REQ-2077 | assert | the same | `prefix-check --json` | `alwaysOn.bytes`, `alwaysOn.tokens`, `onInvoke.bytes`, `onInvoke.tokens` are numbers; `alwaysOn.tokens < 2000` |
| AC-2077c | REQ-2077 | assert | the same | `--max-always-on-tokens 1` then `--max-always-on-tokens 2000` | exit 1 with an `OVER:` line naming the always-on figure; then exit 0 |
| AC-2077d | REQ-2077 | assert | README, FEATURES, USAGE, EXPERIMENTS §29 | read | each names `ALWAYS-ON` and says a comparison between installs uses the always-on figure and `PREFIX:` for a run |

## Expected effect and measurement

| Change | Expected | Pass line |
|---|---|---|
| REQ-2074 | kit on Codex at the smart default, with the two rules written down, solves not below bare Codex | one Codex batch on the public hard bed after the hard run, kit on Codex against bare Codex, 50 cells each (the plan's phase 3). Keep rule: solved not below bare Codex, turns at most 1.3 times bare, tokens at most 1.5 times bare. The November figures were 19 against 24 of 50, 2.0 times the turns, 4.3 times the tokens. Missed: the target stays supported and the EXPERIMENTS row says what to fix next |
| REQ-2077 | the pointer block's figure is visible on its own | no measurement: the test holds the two figures and the 2,000-token cap |

## API contract

No API contract. `prefix-check --json` gains two fields; no field changes.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-34 | pipeline-cost-4 REQ-2039, "`codex` is a legacy target … removal is planned for the next major release" | `codex` is a native target; the promise is withdrawn; no legacy line prints | D214 |
| AM-35 | pipeline-cost-5 REQ-2040, "the last line is `PREFIX: …`" | two lines precede it, `ALWAYS-ON:` and `ON-INVOKE:`; `PREFIX:` stays last | D214 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why write the two rules into the pointer block and not into each agent file? | REQ-2074 | The rules are the orchestrator's: it waits for a seat, it runs the hand-back check. A Codex session reads `AGENTS.md` on every turn and the agent files only inside a seat. Answered 28 December 2026. |
| Q-2 | Why keep `PREFIX:` when the two figures are printed apart? | REQ-2077 | §29 and §31 readings cite it, and `--max-kb` gates it. A run reads both the block and the skill, so the sum is still the per-run figure; the always-on figure is the per-turn one. Answered 28 December 2026. |
