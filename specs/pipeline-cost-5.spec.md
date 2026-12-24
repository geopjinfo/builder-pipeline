# Spec — pipeline-cost-5: the prefix, the delegation shape and the hand-back gate

Module: pipeline-cost-5
Status: ratified
Ratified-by: George ("do them" on the peer audit, 21 December 2026; the text is ratified under the autonomy mandate of 16 November 2026; see Decision log)

> The fifth round of cost work. Source: the peer audit of 21 December 2026 (Library doc "Kit audit against other
> agent pipelines, December 2026"), which read the third-01 per-seat scan beside four studies published since the
> 16 November research passes. It extends `specs/pipeline-cost-4.spec.md` (REQ-2033 to REQ-2039). Maintainer-only;
> it does not ship. REQ-2025 and REQ-2026 stay reserved.

## Intent

> "Measure and cut what enters context per run. Cheap seats explore and plan, the session implements up to MEDIUM,
> the builder runs only on ADDITIVE and FULL. Make the tester reachable with a gate on the builder's hand-back.
> Run a host compatibility pass before fourth-01." — the audit's ranked proposals 1, 2, 3, 6 and 9.

The readings behind each row:

| Reading | Value | Source |
|---|---|---|
| Harness effect on success against cost | success within 1.8 points, cost up to 5.1 times; short tasks pay for the prefix | HarnessTax, arXiv 2612.05657, 7,092 runs |
| Eight harnesses, one model | scores within 1.3 points, tokens up to 2.3 times | MiniMax Code, arXiv 2612.13801 |
| Cheap workers | help when they plan and explore; implementers below the solo baseline | Teams of coding agents, arXiv 2610.17471 |
| Context files | generated files cost 20 percent more and solve less; minimal developer files help | Evaluating AGENTS.md, arXiv 2602.11988 |
| Kit cells that never delegated against cells that ran the builder | 19 of 19 at 0.92 USD, 2.05 weak assertions; 30 of 31 at 1.29 USD, 3.29 weak assertions | third-01 per-seat scan |
| Fixed overhead on cheap task kinds | 0.3 to 0.5 USD per run over bare; 512,698 bytes installed after REQ-2037 | third-01, pipeline-cost-4 |
| Tester calls in 50 runs | 1 | third-01 per-seat scan |
| Host changes since third-01 | `-p` exits 1 on an unchecked action (2.1.337); `-p` stops before another account's session (2.1.341); `CLAUDE_CONFIG_DIR` stops `~/.claude` instructions loading (2.1.347) | Claude Code changelog |

## Scope

- In: a free check that measures what the kit puts into a session's context (REQ-2040) · a lean install (REQ-2041) and
  its short pointer block (REQ-2042) · the session as the builder on SMALL and MEDIUM (REQ-2043) · read-only explorer
  seats before a plan (REQ-2044) · a `SubagentStop` gate on the builder's hand-back (REQ-2045) · named host stops in the
  loop runner (REQ-2046) · EXPERIMENTS §29.
- Out: changing the default install (D173 of the audit: after the lean arm measures at or under 1.2 times arm B) ·
  removing seats · a session-model switch · REQ-2025 and REQ-2026 · the accounts usage work (`specs/accounts-usage-2.spec.md`).

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/prefix-check.cjs` and `hooks/claude-code/handback-gate.cjs`.
- Hooks are copied, never armed (REQ-1816). The gate passes when its key is off, when the profile is untrusted and
  when `stop_hook_active` is true.
- `prefix-check` is a free check: no §16 feature, no off state. It reads files and never writes one.
- `sessionBuilds`, `explorers` and `handbackGate` are `experimental-off`. With every key off, the skill text, the
  install and the loop runner behave as pipeline-cost-4 left them. Rule 1 of the skill (a production-source diff never
  goes SOLO) stands with every key.
- `agents/*.md` and `agents/experimental/*.md` stay neutral. The explorer is an experimental persona: installed with
  `--experimental`, never by default.
- `--lean` never removes a file. The lock records it; `upgrade` repeats it; `--tools` typed with `--lean` wins.

## Actors

| Actor | Source |
|---|---|
| the orchestrator | skills/build-module-pipeline.md, skills/references/sizing.md |
| the module builder | agents/module-builder.md |
| the module explorer | agents/experimental/module-explorer.md |
| the person installing the kit | cli.js `unpack`, `upgrade` |
| the loop runner | scripts/lib/board-loop.cjs, scripts/lib/orch-worker-claude-code.cjs |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2040 | `npx builder-pipeline run prefix-check [--tool claude-code] [--max-kb N] [--json]` reads the installed files a Claude Code session loads and prints one line per file with its bytes and an estimated token count (bytes divided by 4, labelled `~`), in four groups: `session` (the pointer block inside the pointer file), `skill` (the pipeline skill), `references` (loaded on demand) and `seats` (each agent file). It ends with one total per group and `PREFIX: <session + skill bytes> bytes (~<tokens> tokens)`. With `--max-kb N` the check exits 1 when session plus skill exceed N kilobytes, else 0. A missing install prints `prefix-check: no kit install for <tool>` and exits 2. No §16 feature. | the orchestrator, the person installing the kit | behaviour | intent, D164 |
| REQ-2041 | `unpack --lean` installs the `pipeline` tool group with the core files and writes the lean pointer block (REQ-2042) in place of the full one. The lock records `install.lean: true`; `upgrade` repeats it without the flag; `--no-lean` on `upgrade` returns to the full block on the next pointer write. `--tools` typed beside `--lean` names the groups and `--lean` keeps the short block. The dry run and `unpack` print `lean: pipeline group + short pointer block`. | the person installing the kit | behaviour | intent, D165 |
| REQ-2042 | The lean pointer block has at most 12 lines between the kit markers. It names: the profile and the discovery prompt, the pipeline skill, the personas folder, the features command, the ledger paths, the human-author commit rule. It names no utility skill and carries no prose beyond those lines. | the person installing the kit | behaviour | intent, D165 |
| REQ-2043 | With `features.sessionBuilds` on, the SMALL and MEDIUM tracks run Phase 2 as the orchestrator's own edit: a red test first, one change at a time, then `track-check` and `bite-check` as before, then Phase 3 by the orchestrator. No `module-builder` dispatch below ADDITIVE. The builder seat runs on FIX, ADDITIVE and FULL as before. A broken limit escalates as REQ-2003 and REQ-2013 say. With the key off, SMALL and MEDIUM dispatch the builder as REQ-2002 and REQ-2012 say. The skill's rule "every run dispatches at least one seat" names this key as its second exception; rule 1 stands. | the orchestrator | behaviour | intent, D166 |
| REQ-2044 | With `features.explorers` on, the orchestrator may dispatch up to `maxExplorers` (default 4) `module-explorer` seats in one message before Phase 1 on ADDITIVE and FULL, each with one question about the repository. An explorer is read-only, runs on the `low` tier and returns at most 40 lines of findings with `file:line` citations and no code. The planner's brief carries the findings. The explorer never runs on SMALL or MEDIUM. The persona ships in `agents/experimental/` and installs with `--experimental`. | the orchestrator, the module explorer | behaviour | intent, D167 |
| REQ-2045 | With `features.handbackGate` on, `hooks/claude-code/handback-gate.cjs` (a `SubagentStop` hook) reads the stopping seat's `agent_type`; when it is in `features.handbackGate.seats` (default `module-builder`) and `stop_hook_active` is false, the hook requires the seat's `last_assistant_message` to carry a test result line (the project's tier or test command output, or `tests:`), a `bite-check` line (`BITE:` or `WEAK:`) and a `files changed:` line. A missing line returns `decision: block` with a reason that names REQ-2036 and the missing lines. The seat continues and completes its hand-back. Any other seat, the key off, an untrusted profile or `stop_hook_active` true passes. Copied, never armed. | the module builder | refusal | intent, D168 |
| REQ-2046 | The loop runner names two host stops. A worker exit with a result or stderr text that says auto mode could not check an action is `STOPPED-UNCHECKED-ACTION`; a text that says the session belongs to another account or API key is `STOPPED-ACCOUNT-SWITCH`. Each is the pass's `why`, counts as a failed pass, and is never retried on the same account without a person. `adapters/claude-code.md` says that an account's config dir carries its own settings and instructions because `~/.claude` instructions do not load under `CLAUDE_CONFIG_DIR` (Claude Code 2.1.347). | the loop runner | refusal | intent, D169 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2040a | REQ-2040 | assert | a project with the Claude Code install | `prefix-check` | four groups, one `PREFIX:` line with bytes and `~` tokens, exit 0 |
| AC-2040b | REQ-2040 | assert | the same | `prefix-check --max-kb 1` | exit 1; `--max-kb 10000` exit 0 |
| AC-2040c | REQ-2040 | assert | the same | `prefix-check --json` | `groups.session`, `groups.skill`, `groups.references`, `groups.seats`, `prefixBytes`, `prefixTokens` |
| AC-2040d | REQ-2040 | assert | an empty folder | `prefix-check` | `prefix-check: no kit install for claude-code`, exit 2 |
| AC-2040e | REQ-2040 | assert | `scripts/lib/tool-groups.cjs` | read | `prefix-check` is in the `pipeline` group |
| AC-2041a | REQ-2041 | assert | a fresh project | `unpack --tool claude-code --lean` | the lock has `install.lean: true` and `toolGroups: ["pipeline"]`; no `.claude/agents/module-reviewer.md`; the pointer block is the lean one |
| AC-2041b | REQ-2041 | assert | that project | `upgrade --tool claude-code` | the output says `lean`, the block stays lean |
| AC-2041c | REQ-2041 | assert | the same | `upgrade --tool claude-code --no-lean --force` | the block is the full one; the lock has `lean: false` |
| AC-2041d | REQ-2041 | assert | a fresh project | `unpack --tool claude-code --lean --tools pipeline,audit` | the lock has both groups and `lean: true` |
| AC-2042a | REQ-2042 | assert | the lean install | read the pointer file | at most 12 lines between the markers; `PIPELINE_PROFILE.md`, `build-module-pipeline`, `.claude/agents/`, `features`, `Co-Authored-By` present; `caveman`, `graphify`, `status-and-next` absent |
| AC-2042b | REQ-2042 | assert | the full install | read | the block is unchanged from pipeline-cost-4 (more than 12 lines, names the utility skills) |
| AC-2043a | REQ-2043 | assert | `scripts/lib/profile.cjs` | read | `sessionBuilds` is `experimental-off`, experiment `§29` |
| AC-2043b | REQ-2043 | assert | the pipeline skill and the sizing reference | read | each names `features.sessionBuilds`, the session's red test first, no builder below ADDITIVE, the builder on FIX, ADDITIVE and FULL, and that rule 1 stands |
| AC-2043c | REQ-2043 | assert | the skill | read | the "every run dispatches at least one seat" rule names `features.soloTrack` and `features.sessionBuilds` as its two exceptions |
| AC-2044a | REQ-2044 | assert | `scripts/lib/profile.cjs` | read | `explorers` is `experimental-off` with `maxExplorers: 4`, experiment `§29` |
| AC-2044b | REQ-2044 | assert | `agents/experimental/module-explorer.md` | read | neutral frontmatter: `capabilities: read-only`, `tier: low`; the body names 40 lines, `file:line`, no code |
| AC-2044c | REQ-2044 | assert | a fresh project | `unpack --tool claude-code` | no `.claude/agents/module-explorer.md`; with `--experimental` it exists with `model: haiku` |
| AC-2044d | REQ-2044 | assert | the skill or the sizing reference | read | names `features.explorers`, `maxExplorers`, one question each, before Phase 1, never on SMALL or MEDIUM |
| AC-2044e | REQ-2044 | assert | `scripts/lib/tool-groups.cjs` | read | `module-explorer` is in the `pipeline` group |
| AC-2045a | REQ-2045 | assert | the key on, `agent_type: module-builder`, a message with the three lines | `decide` | passes |
| AC-2045b | REQ-2045 | assert | the same, a message with no `bite-check` line | `decide` | `block: true`; the reason names REQ-2036 and `bite-check` |
| AC-2045c | REQ-2045 | assert | the same, no `files changed:` and no test line | `decide` | blocks; the reason names both |
| AC-2045d | REQ-2045 | assert | `agent_type: module-tester` | `decide` | passes |
| AC-2045e | REQ-2045 | assert | `stop_hook_active: true`, or the key off | `decide` | passes |
| AC-2045f | REQ-2045 | assert | adapters/lib/claude-code.cjs `hooksSettings`, adapters/claude-code.md, hooks/README.md, FEATURES.md | read | a `SubagentStop` entry for `handback-gate.cjs`; the docs name the three lines |
| AC-2046a | REQ-2046 | assert | a result text "auto mode could not check this action" with exit 1 | `hostStop` | `STOPPED-UNCHECKED-ACTION` |
| AC-2046b | REQ-2046 | assert | a stderr text "This session belongs to another account" | `hostStop` | `STOPPED-ACCOUNT-SWITCH` |
| AC-2046c | REQ-2046 | assert | a plain failure text | `hostStop` | null |
| AC-2046d | REQ-2046 | assert | adapters/claude-code.md | read | names `CLAUDE_CONFIG_DIR`, 2.1.347 and the account dir's own settings |

## Expected effect and measurement

Written before the run. Benchmark batch `fourth-01` on the third bed (T35 to T44, seeds 1 to 5), four arms:
E (PR 50 defaults), E-fg (`foregroundGuard` on), E-lean (`--lean` install), E-plan (`sessionBuilds`, `explorers` and
`handbackGate` on, with `--experimental`).

| Change | Expected | Keep rule |
|---|---|---|
| REQ-2040 to REQ-2042 | measured before the run (`prefix-check`, 21 Dec): E prefix 39,790 bytes, E-lean 38,847; the lean block cuts 2.4 percent because the skill is 37,976 of the bytes; the lean install cuts the installed instruction files 342,665 → 254,152 and the seat files 72,580 → 28,437. Expected: a small cost fall on the cheap task kinds; the skill is the next prefix lever (reserved for a next spec) | E-lean over B at most 1.2 on cost per run; solved at least 49 of 50; the skill's share of the prefix is reported |
| REQ-2043 | cells that would have dispatched the builder on SMALL or MEDIUM cost as the non-delegating cells did (0.92 USD) | E-plan cost per run at most 1.0 USD; weak assertions at most 2.2 |
| REQ-2044 | planner briefs on ADDITIVE and FULL carry findings; planner turns fall | no rise in cost on FULL cells |
| REQ-2045 | every builder hand-back carries the three lines; 0 `WEAK:` lines reach the report unfixed | weak assertions at most 2.0 per run where the builder ran |
| REQ-2046 | 0 cells misread a host stop as a verdict failure | every stop in the records carries its name |

**Measured (2026-12-23, fourth-01, 250 cells, kit main d12f920).** E 49 of 50 at 1.05 USD per run, 1.41 [1.31, 1.54]
times B. E-lean 45 of 50 at 1.31 USD, 1.75 [1.62, 1.94] times B: rule not met (REQ-2040 to REQ-2042); the lean
install delegated more (builder 31 of 50 runs, tester 13) and wrote more cache tokens, and the block is 2.4 percent of
the prefix. E-plan 45 of 50 at 1.14 USD (rule 1.0 not met), weak 1.70 (rule 2.2 met), 3 SMALL or MEDIUM runs, 0
explorer dispatches, 16 builder hand-backs: REQ-2043 to REQ-2045 had too little surface on this bed to be read.
REQ-2046: 0 host stops in 250 cells. Decisions D180 to D183 below; EXPERIMENTS §29; Library
`benchmark/fourth-01/fourth-01-report.md`.

## API contract

No API contract — the module is one script, one flag, one hook, three keys, one persona and skill text.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | the module adds no decision rule an oracle must apply | dropped — no oracle entry is needed |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-11 | pipeline-sizing REQ-2002, "SMALL is one module-builder dispatch" | unchanged with `sessionBuilds` off; with it on, the orchestrator's own edit takes Phase 2 | D166 |
| AM-12 | pipeline-cost REQ-2012, "MEDIUM runs Phase 2 as one module-builder dispatch" | the same | D166 |
| AM-13 | toolkit-unpack-groups, the default install | unchanged; `--lean` is a named choice, not the default | D165 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why not make the lean install the default now? | REQ-2041 | The evidence rule: the default changes after E-lean reads at or under 1.2 times arm B (the audit's D173). A flag ships now so the arm can run. Answered 21 December 2026 under the autonomy mandate. |
| Q-2 | Why does the session build on SMALL and MEDIUM when rule 1 forbids SOLO? | REQ-2043 | Rule 1 forbids a run with no red test and no tiers. `sessionBuilds` keeps the red test, `track-check`, `bite-check` and the full tiers; it removes the seat, which the per-seat scan and the teams study both name as the cost and the weak tests. Answered 21 December 2026 under the autonomy mandate. |
| Q-3 | Why a `SubagentStop` hook and not a `PostToolUse` hook on the dispatch? | REQ-2045 | `SubagentStop` can block and hand the seat a reason, so the builder completes its own hand-back. A `PostToolUse` hook can only tell the orchestrator afterwards. Answered 21 December 2026 under the autonomy mandate. |
| Q-4 | Why ship the explorer as an experimental persona? | REQ-2044 | It adds bytes to every seat install, and the evidence for cheap planners comes from one model family on one bed. Experimental keeps it out of the default install until E-plan reads. Answered 21 December 2026 under the autonomy mandate. |

## Decision log

Kit decision ids continue the kit's own sequence (D163 was the last). The audit doc's proposed decisions D171 to D175 are George's approvals; they map to D164 to D170 here.

| Id | Decision | Why |
|---|---|---|
| D164 | `prefix-check`, a free check: what the kit puts into a session's context, in bytes and estimated tokens, by group. | HarnessTax and MiniMax: on short tasks the prefix is the cost. The kit measured installed bytes, not what enters context. A number nobody prints is never cut. |
| D165 | `--lean`: the pipeline group and a pointer block of at most 12 lines, recorded in the lock; not the default until measured. | The ETH study: minimal developer-written files help, longer ones cost. Arm B at 10 lines solved 46 of 50 at 0.75 USD. The audit's D173 makes the default change conditional. |
| D166 | `features.sessionBuilds`: the orchestrator builds SMALL and MEDIUM itself; the builder seat runs from FIX up. | The 19 kit cells that never delegated solved 19 of 19 at 0.92 USD with fewer weak tests; the teams study finds cheap implementers below the solo baseline. The red test and the tiers stay. |
| D167 | `features.explorers`: read-only low-tier seats answer one question each before a FULL or ADDITIVE plan. | The teams study: a strong lead with cheap planners matched an all-strong team at 70 percent lower cost; returns rose to 16 planners. Four is the cap because implementers and verifiers plateaued at four. |
| D168 | `features.handbackGate`: a `SubagentStop` hook refuses a builder stop without a test line, a bite-check line and a files-changed line. | The tester ran once in fifty runs; REQ-2036 put the lines in the builder's contract; a hook makes the contract hold where the seat forgets it. |
| D169 | Two named host stops in the loop runner, and the `CLAUDE_CONFIG_DIR` note. | Claude Code 2.1.337, 2.1.341 and 2.1.347 changed what a headless exit means; a stop read as a verdict failure would be retried and counted wrong in fourth-01. |
| D170 | fourth-01 measures PR 50 and this spec in one batch of four arms. | One batch costs less than two, and the arms share the bed and the controls. |
| D180 | 2026-12-23. fourth-01 read: the §28 defaults are `keep` (E 49 of 50 at 1.05 USD, weak 1.74, patch 2.72); REQ-2037's cheap-task ratio (1.86, 1.98, 1.31 times B on T35, T39, T41; rule 1.3) and REQ-2033/2034 (one timer call in E-fg with the hook armed) stay open; `foregroundGuard` stays `experimental-off`. | The rules were written before the run; a rule not met is a row, not a quiet edit. The cheap-task overhead is the prefix, which the extras switch did not touch. |
| D181 | The lean install is not the default (the audit's D173 is dropped); `--lean` stays as a named, measured option. The skill's share of the prefix is taken by smart mode (`specs/pipeline-smart.spec.md`, EXPERIMENTS §31, PR 52): a short router that sizes the task and loads one playbook, measured in fifth-01 against this batch's arm E. | E-lean 1.75 times B at 45 of 50 against 1.2 and 49; the block is 943 of 39,790 prefix bytes and the skill 37,976. |
| D182 | `sessionBuilds`, `explorers` and `handbackGate` stay `experimental-off`; their measurement moves to a bed with SMALL, MEDIUM and FULL tasks (the g12 shape: T9, T14, T16 to T18, T21), not the audit tasks of the third bed. | E-plan gave the keys 3, 10 and 16 runs of surface and no explorer ran; the arm reads as E within noise, which is no reading. |
| D183 | The `Track:` line is a fix item: 25 to 34 of 50 kit runs per arm carried none in fourth-01, so the harness and the experimental keys read the track from nothing. | REQ-2001 asks for a declared track on every run; a free check or the hand-back check can hold a run that ends without one. |
| D195 | delegation-01 read (2026-12-24): `explorers` is dropped. 80 kit runs on two beds installed and named the persona; none dispatched it. The persona file `agents/experimental/module-explorer.md`, the key, its FEATURES row and the §29 rules that name it go in a code PR; the planner seat stays. | A seat the orchestrator never reaches is text in every FULL and ADDITIVE run for nothing. |
| D196 | `sessionBuilds` and `handbackGate` stay `experimental-off`. E-plan against E on `ledger-api`: cost ratio 1.00 [0.86, 1.12], weak 1.90 against 1.20, 30 of 30 both; the session built 4 of 5 SMALL cells itself at the builder's price; the gate blocked nothing in 25 builder returns and read "bite-check not configured" on this bed. Fix items: the hand-back check reads the project's test command from the profile so bite-check runs on every bed, and `refuseWeak` lives in the skill's hand-back check (D194). | No saving to keep, no block to read; the check that would have refused the weak tests did not find its command. |
