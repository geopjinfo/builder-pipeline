# Spec — plain-default: the plain install is the default, the pipeline is the assurance mode

Module: plain-default
Status: drafted under the autonomy mandate of 16 November 2026; George chose "go as recommended" on the hard public-bed
reading on 30 December 2026 (plain Claude Code with a short conventions file as the default, the kit as an opt-in
high-assurance mode, the Codex target kept)

> The twelfth round of cost work, read from the four public batches and the Codex batch of 28 to 30 December 2026
> (EXPERIMENTS §33). It amends `specs/pipeline-smart-6.spec.md` (REQ-2071), `specs/pipeline-cost-4.spec.md`
> (AC-2037d) and `specs/toolkit-unpack-groups.spec.md` (the no-flag install). Maintainer-only; it does not ship.

## Intent

Four batches on a public bed (SWE-Bench Pro V2, js, ts and python tasks, one Sonnet-class model) measured plain
Claude Code with one short conventions file against the kit's default install. On 257 distinct tasks plain Claude
Code resolved 85 to 96 percent at one run each. Two random samples and one hard subset saturated before a kit reading
was possible; a screen of 200 tasks found plain Claude Code failing 9, under the 15 the pre-registration needs for a
sample. The kit costs 1.2 to 1.4 times plain on the kit's own bed and could show no solve-rate gain on the public
one. The one measured gain this round is on Codex: the kit on Codex solved 50 of 50 against 40 of 50 for bare Codex,
within the turn and token bars, with no test tampering against ten runs.

Three changes follow. `unpack` installs the plain layout by default: one conventions block of at most 12 lines in
the tool's instruction file, `PIPELINE_PROFILE.md` for the project facts, and nothing else. `--assurance` installs the
kit as 2.3.0 installed it (the smart router, the personas, the hooks copied and not armed, the ledgers, the
templates); it is the mode for a change that needs a plan, tests first, an audit and a record, and the mode the Codex
measurement recommends. The lock records the mode, `upgrade` repeats it, and an install from before this release
reads as `assurance`, so no existing install loses a file without a flag.

## Scope

- In: the `unpack` default and `--assurance` / `--plain` (REQ-2100) · the plain block (REQ-2101) · the lock, `upgrade`,
  `verify` and the narrowing rule (REQ-2102) · the setup texts (REQ-2103) · README, GUIDE, FEATURES, UNPACK,
  SETUP_PROMPT, the adapters, llms.txt · D244 to D247 · EXPERIMENTS §27, §31, §33 · the README evidence table.
- Out: a change to any persona, skill or hook · the Codex target (kept, REQ-2074) · a version bump or tag (covered by
  George's standing OK of 30 December 2026, done in the release PR) · a batch of the plain install (pre-registered
  by the benchmark, not run here) · the no-Node fallbacks `scripts/unpack.sh` and `unpack.ps1` (they copy the kit
  and have no mode; UNPACK.md says so).

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/`.
- The plain install writes under the project root only `PIPELINE_PROFILE.md`, the pointer file's block and
  `builder.lock.json`; nothing under `.claude/`, `.codex/`, `.agents/`, `.builder/`, no ledger, no template, no
  `.gitignore` line.
- The plain block is at most 12 lines between the markers and at most 1,200 bytes; it names no persona, skill, hook
  or ledger; every tool gets the same block (the Cursor frame around it as before).
- The assurance install is byte for byte the 2.3.0 install: the same files, the same lock keys, the same caps
  (AM-29, AM-36: install at most 625,000 bytes).
- A lock without `install.mode` reads as `assurance`. `upgrade` never removes a file because of the mode; only
  `--prune` does, after a backup, and never a locally edited file.
- Hooks are copied, never armed (rule 10), in the assurance mode as before.
- No bed name ships in kit text (`genericity`).

## Actors

| Actor | Source |
|---|---|
| the installer | cli.js (`unpack`, `upgrade`, `verify`) |
| the setup skills | skills/builder-init.md, skills/setup-builder.md, SETUP_PROMPT.md |
| the ledgers | EXPERIMENTS.md, README.md, DECISIONS.md, CHANGELOG.md |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2100 | `unpack` with no mode flag installs the plain layout: the plain block (REQ-2101) in each selected tool's pointer file, `PIPELINE_PROFILE.md` copy-if-absent, the lock with `install.mode: "plain"`, and no other file. `--assurance` installs the kit as before (`install.mode: "assurance"`); `--plain` stays accepted. `--tools`, `--lean`, `--smart`, `--no-smart`, `--extras`, `--experimental` and `--models` imply `--assurance`; one of them typed beside `--plain` is a usage error that names both. The install prints `mode: plain — …` or `mode: assurance — …`; on `--tool codex` the plain line adds that the kit measured a solve-rate gain on Codex (EXPERIMENTS §33) and that `--assurance` installs it. The next-steps text of a plain install names the discovery prompt, `verify` and `upgrade --assurance`. | the installer | behaviour | §33: no kit gain on the public bed; codex-02 |
| REQ-2101 | The plain block has at most 12 lines between the markers and at most 1,200 bytes. It says: run the project's tests and typecheck before you finish (with the §16 `commands.typecheck` command when the profile sets one); write a test for every behaviour you add or fix and weaken no existing test; add no dependency; keep the code style, no comments that restate the code, no TODO markers; commits and PRs carry human authors only; project facts are in `PIPELINE_PROFILE.md`; the pipeline (plan, tests first, audit, record) installs with `upgrade --assurance`. The same block goes to every tool; the Cursor frame is kept. `upgrade` re-renders it from the profile. | the installer | behaviour | the B arm's file |
| REQ-2102 | The lock records `install.mode`; a lock without it reads as `assurance`. `upgrade` without a flag repeats the mode. `upgrade --plain` over an assurance install re-wires the block, keeps every other kit-written file as `kept (outside the install mode)` (a locally edited one as `kept (local edit)`), and `--prune` backs them up and deletes them; the summary counts them. `upgrade --assurance` over a plain install adds the kit files and replaces the block. `verify` prints `mode: plain` or `mode: assurance` from the lock; in plain mode it checks the profile and the pointer block and skips the ledger, persona and skill checks as `SKIP (plain install)`. `uninstall` is unchanged. | the installer | behaviour | an install must never lose a file without a flag |
| REQ-2103 | `builder-init` asks the person for the mode before the install, recommends plain, and runs `unpack` with `--assurance` only on their yes; `setup-builder` (installed by the assurance mode alone) runs `unpack --assurance`; SETUP_PROMPT.md, README, GUIDE, FEATURES, UNPACK, llms.txt and the adapters describe the two modes, the plain default and the Codex reading. | the setup skills | behaviour | the default must be the one the texts describe |
| REQ-2104 | EXPERIMENTS §33 records the four public batches and the Codex batch with their ids, paths, counts, costs and the pre-registered rules; §27 records the low-tier reading; §31 says the smart install is the assurance mode's default since this release; the README evidence table carries one row per batch; the plain install is the arm the next third-bed batch measures (keep rule: solved at least the plain file's, cost at most 1.1 of it). `tests/experiments.test.mjs` counts 33 sections. | the ledgers | record | §33 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2100a | REQ-2100 | assert | an empty project | `unpack --tool claude-code` | `CLAUDE.md` holds the plain block; `PIPELINE_PROFILE.md` and `builder.lock.json` exist; no `.claude/`, `tasks/`, `specs/`, `DEFERRED_TASKS.md`, `DECISIONS.md`, `.gitignore`; the lock says `mode: "plain"`; stdout has `mode: plain` |
| AC-2100b | REQ-2100 | assert | an empty project | `unpack --tool claude-code --assurance` | the router is the pipeline skill, the personas, hooks, ledgers and templates are there as in 2.3.0; the lock says `mode: "assurance"`, `smart: true`; stdout has `mode: assurance` |
| AC-2100c | REQ-2100 | assert | an empty project | `unpack --tool claude-code --tools spec` and `--lean`, `--no-smart`, `--extras` each | the lock says `mode: "assurance"`; `unpack --tool claude-code --plain --tools spec` exits 1 and names both flags |
| AC-2100d | REQ-2100 | assert | an empty project | `unpack --tool codex` | `AGENTS.md` holds the plain block; stdout names the Codex reading and `--assurance`; no `.codex/`, no `.agents/` |
| AC-2100e | REQ-2100 | assert | an empty project | `unpack --tool claude-code,codex,cursor` | one plain block in `CLAUDE.md`, one in `AGENTS.md`, the framed one in `.cursor/rules/builder-pipeline.mdc` |
| AC-2101a | REQ-2101 | assert | the block for each of the eleven tools | read | at most 12 lines between the markers, at most 1,200 bytes, no persona, skill, hook or ledger word; the seven rules present; `upgrade --assurance` named |
| AC-2101b | REQ-2101 | assert | a project whose profile sets `commands.typecheck` to `npm run typecheck` | `unpack --tool claude-code` | the block's first rule names `npm run typecheck`; without it the rule names the typecheck in words |
| AC-2102a | REQ-2102 | assert | a 2.3.0 lock without `mode` (an assurance install) | `upgrade --tool claude-code` | the kit files are refreshed, nothing is kept outside or pruned, the lock gains `mode: "assurance"` |
| AC-2102b | REQ-2102 | assert | an assurance install | `upgrade --tool claude-code --plain`, then `--plain --prune` | first: the block is the plain one, the kit files are `kept (outside the install mode)` and counted; then: they are backed up and deleted, a locally edited one is kept and named, the lock lists only what remains |
| AC-2102c | REQ-2102 | assert | a plain install | `upgrade --tool claude-code --assurance` | the kit files are added, the block is the full one, the lock says `assurance` |
| AC-2102d | REQ-2102 | assert | a plain install, then an assurance install | `verify` | plain: `mode: plain`, the profile and block pass, the ledger checks read `SKIP (plain install)`, exit 0; assurance: `mode: assurance`, the checks as before |
| AC-2037d′ | AM-42 | assert | an empty project | `unpack --tool claude-code --assurance` | the installed bytes stay under 625,000; the plain install stays under 40,000 |
| AC-2103a | REQ-2103 | assert | the setup skills and texts | read | `builder-init` asks for the mode and recommends plain; `setup-builder` runs `unpack --assurance`; README, UNPACK, GUIDE, FEATURES, SETUP_PROMPT name `--assurance` and the plain default |
| AC-2104a | REQ-2104 | assert | EXPERIMENTS.md, README.md | read | 33 sections without a gap; §33 names the five batches, their decision ids and paths; the README table has a row per batch; §31's title says assurance mode |

## Expected effect and measurement

The plain install is the arm `E-plain` of the next third-bed batch (the benchmark pre-registers it): keep when it
solves at least what the plain conventions file solves and costs at most 1.1 of it. The assurance install is the arm
E of that batch, as before. No batch runs in this change.

| Change | Expected | Pass line |
|---|---|---|
| REQ-2100, REQ-2101 | a fresh install loads one short block and nothing else | `unpack` on a bare project, then `run prefix-check`, reads under 1,500 bytes of always-on text |
| REQ-2102 | no existing install loses a file | `upgrade` over a 2.3.0 lock prunes nothing and installs the same set |

## API contract

No API contract. One new lock field, `install.mode`.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-41 | pipeline-smart-6 REQ-2071, "`unpack` installs the smart layout by default" | within the assurance mode: `unpack --assurance` installs the smart layout, `--no-smart` the full skill; the plain layout is the default | D244 |
| AM-42 | pipeline-cost-4 AC-2037d, "the default Claude Code install stays under the budget" | the assurance install stays under 625,000 bytes; the plain install under 40,000 | D244 |
| AM-43 | toolkit-unpack-groups, "with no `--tools` nothing is filtered and the install is the one it always was" | with no `--tools` and no `--assurance` the install is the plain one; `--tools` implies `--assurance` | D244 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why keep `PIPELINE_PROFILE.md` in the plain install? | REQ-2100 | Project facts live in one file, every kit check reads it, and `upgrade --assurance` later needs no second discovery. It is project-owned and copy-if-absent. Answered 30 December 2026. |
| Q-2 | Why not make the assurance mode the default on Codex, where it measured a gain? | REQ-2100 | One default for every tool is the rule a person can hold in mind; the Codex line at install time carries the reading, and the README says it. One batch on one bed is also one reading. Answered 30 December 2026 (D247). |
| Q-3 | Why does an old lock read as `assurance`? | REQ-2102 | It was a kit install. An upgrade that removed the personas and skills without a flag would change what every session loads without a word (the same rule as Q-2 of pipeline-smart-6). Answered 30 December 2026 (D246). |
