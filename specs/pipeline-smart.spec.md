# Spec — pipeline-smart: size the task first, then load one playbook

Module: pipeline-smart
Status: ratified
Ratified-by: George ("so can we have a smart mode like shape or use correct flow according to the task - measure task first then act or load accordingly?", 23 December 2026; the text is ratified under the autonomy mandate of 16 November 2026; see Decision log)

> The sixth round of cost work. Source: George's ask of 23 December 2026 and the pipeline-cost-5 finding that the
> pipeline skill is 95 percent of the per-run prefix and loads before the run is sized. It extends
> `specs/pipeline-cost-5.spec.md` (REQ-2040 to REQ-2046) and `specs/pipeline-sizing.spec.md` (REQ-2001 to
> REQ-2010). Maintainer-only; it does not ship. REQ-2025 and REQ-2026 stay reserved.

## Intent

> "Measure the task first, then act or load accordingly." — George, 23 December 2026.

Today a session reads the whole pipeline skill (37,976 bytes) on every run and sizes the task afterwards, at Phase
0.5, from the brief, and again after the builder returns, with `track-check`. A SMALL run then carries the text of
the planner, the four auditors, the reviewer, the behavioural gate and the close-out, and uses none of it. The lean
install (REQ-2041) cut the pointer block and the seat files; it could not cut the skill, because one file held every
track.

The smart install turns the order round. The installed skill is a short **router**: load the profile, size the
brief with `size-task`, write the track, read **one** playbook for that size. The full pipeline stays whole, as a
companion file the router loads when the size says FIX, ADDITIVE, FULL, PLATFORM or RULINGS, or when a small run
escalates. Nothing of the pipeline's rules changes: the same tracks, the same limits, the same escalation direction,
the same report header.

The readings behind each row:

| Reading | Value | Source |
|---|---|---|
| The pipeline skill's share of the per-run prefix | 37,976 of 39,790 bytes (95 percent); the lean block cut 2.4 percent | pipeline-cost-5, `prefix-check`, 21 Dec |
| Cells on the small task kinds that paid for the full prefix | 44 of 50 third-01 kit cells ran SMALL or MEDIUM | third-01 per-seat scan |
| Fixed cost per run over the bare agent on the cheap task kinds | 0.3 to 0.5 USD | third-01, pipeline-cost-4 |
| Short tasks pay for the prefix; the harness moves cost, not solved rate | HarnessTax, MiniMax Code | peer audit, 21 Dec |
| The prefix of a smart install against the default install, measured before the run | 6,790 against 40,155 bytes; a SMALL run adds 3,726, a MEDIUM run 4,025, a full run 37,900 | this spec, 23 Dec |
| fourth-01: the lean install against the default | E 49 of 50 at 1.05 USD; E-lean 45 of 50 at 1.31 (the seat set cut, larger patches); lean failed its keep rule | fourth-01, 23 Dec |

## Scope

- In: a free check that sizes a brief before the diff exists (REQ-2051) · a router skill that loads one playbook
  (REQ-2052) · two steps-only track playbooks (REQ-2053) · `unpack --smart` and `--no-smart` (REQ-2054) ·
  `prefix-check` on a smart install (REQ-2055) · EXPERIMENTS §31.
- Out: changing the default install (the keep rule of §31 decides) · any change to the tracks, their limits or the
  escalation rule · a rewrite of the full pipeline skill (it stays one file, installed whole as the companion) · a
  model-based sizer (the sizer is pattern reading over the brief) · the Codex target (legacy, REQ-2039).

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/size-task.cjs`.
- `size-task` is a free check: no §16 feature, no off state; it reads the brief and never writes a file. The
  orchestrator passes `--medium` and `--solo` only when those features are on, as for `track-check` (D145).
- The size is a floor (REQ-2003). `size-task` never answers higher than its evidence supports and never stops a run;
  `track-check` after the builder returns is still the measure, and nothing de-escalates.
- The router and the full skill share one `name` and one `description`: the same phrases trigger both; a project
  sees one skill either way.
- The track playbooks repeat no rule the router states; the reasons stay in `references/sizing.md` and
  `references/tracks-and-scope.md`.
- `--smart` is a named choice, not the default, recorded in the lock and repeated by `upgrade`. The default install
  is unchanged: the full skill as `SKILL.md`, no companion file.
- Every installed file maps to one tool group (`tests/toolkit-unpack-groups.test.mjs`).

## Actors

| Actor | Source |
|---|---|
| the orchestrator | skills/smart/build-module-pipeline.md, skills/build-module-pipeline.md, skills/references/track-small.md, skills/references/track-medium.md |
| the person installing the kit | cli.js `unpack`, `upgrade` |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2051 | `npx builder-pipeline run size-task --brief <file> \| --text "<brief>" [--medium [6]] [--solo [2]] [--max-files 4] [--src a,b] [--protected a,b] [--json]` reads a brief and prints `SIZE: <track> — <reason>` and `load: <playbook>`. The reading, in order: a `Track:` or `Size hint:` line that names a track word wins (MEDIUM without `--medium` is ADDITIVE; SOLO without `--solo` beside a production source file is SMALL); a phrase for a new bounded context is FULL; a new dependency, a new permission key or a named path under `--protected` is ADDITIVE; the production source files the brief names (classified as `track-check` classifies a diff) against the file and module limits, and the additions it names (a migration or table, a public operation) against the one-addition rule, give SMALL, MEDIUM (with `--medium`) or ADDITIVE; only docs, tests or ledger files named is SOLO; with `--solo`, at most that many source files and no addition is SOLO; nothing named is SMALL. A denial (`no new route`) is not a signal. `load` is `references/track-small.md` for SOLO and SMALL, `references/track-medium.md` for MEDIUM, `full-pipeline.md` for the rest. Exit 0 for SOLO and SMALL, 3 for MEDIUM, 1 for the rest, 2 on a bad argument. `--json` carries track, reason, load, exit, hint, human, files, modules, additions, signals. A free check. | the orchestrator | behaviour | intent, D175, D179 |
| REQ-2052 | `skills/smart/build-module-pipeline.md` is the router: the same `name` and `description` as the full skill, under 80 lines and 6 KB. It loads the profile, runs `size-task` on the brief, writes `Track:` to `state.md`, and names one playbook per answer: `references/track-small.md` (SOLO, SMALL), `references/track-medium.md` (MEDIUM), `full-pipeline.md` (FIX, ADDITIVE, FULL, PLATFORM, RULINGS); it says to read one, not two, and where a small run continues when a limit breaks. It states the rules that hold at every size: the non-negotiables, the foreground rule, `Human: none`, context hygiene, the one-seat rule and its two exceptions, the report header, the staging and commit rules, one run per session. Every `references/` link resolves beside it. | the orchestrator | behaviour | intent, D176 |
| REQ-2053 | `skills/references/track-small.md` (SOLO and SMALL) and `skills/references/track-medium.md` (MEDIUM) hold the steps of those tracks and nothing else: Phase 0.5 (record the track), Phase 2 (the one builder dispatch, or the orchestrator's edit with `features.sessionBuilds` or `features.soloTrack`; then `track-check` and `bite-check`; the hand-back check), Phase 3 (the orchestrator runs typecheck and the tiers), Phase 4 on MEDIUM (one auditor by REQ-2027), Phase 7 (the report header), and the escalation into the full playbook from Phase 1 as ADDITIVE. They install with the other references in every install; the full skill points at both from Phase 0.5 and names `size-task`. | the orchestrator | behaviour | intent, D177 |
| REQ-2054 | `unpack --smart` installs the router as the pipeline skill (`SKILL.md`, or `.builder/playbooks/build-module-pipeline.md`) and the full skill's body, without its frontmatter, as `full-pipeline.md` beside it (`.builder/playbooks/full-pipeline.md` on the dotBuilder layout), kit-owned and locked. The lock records `install.smart: true`; `upgrade` repeats it without the flag; `--no-smart` on `upgrade` returns to the full skill and reports the companion file as stale. `--smart` composes with `--lean` and `--tools`. The output says `smart: size first …`. Without the flag the install is unchanged and the lock records `smart: false`. | the person installing the kit | behaviour | intent, D178 |
| REQ-2055 | `prefix-check` on a smart install reports `smart: true`, counts `full-pipeline.md` under `references` (loaded on demand, with the track playbooks), keeps `PREFIX:` as the pointer block plus the installed skill (the router), and prints one `smart:` line before `PREFIX:`. On a full install nothing changes. | the person installing the kit | behaviour | intent, D176 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2051a | REQ-2051 | assert | a brief naming two files in `src/report/` | `size-task --text` | `SIZE: SMALL — 2 source files named in report, no addition, no dependency`, `load: references/track-small.md`, exit 0 |
| AC-2051b | REQ-2051 | assert | a brief with `Size hint: ADDITIVE` | the same | `SIZE: ADDITIVE — the brief's Size hint: line says ADDITIVE`, `load: full-pipeline.md`, exit 1; `Track: FULL` is FULL; `Track: RULINGS` exits 1 |
| AC-2051c | REQ-2051 | assert | a brief naming a new migration in one file | `--medium` / without | MEDIUM exit 3 with `references/track-medium.md` / ADDITIVE exit 1 naming `features.mediumTrack`; `Size hint: MEDIUM` without `--medium` is ADDITIVE |
| AC-2051d | REQ-2051 | assert | two modules; a new bounded context; a new dependency; a new permission key; a path under `--protected`; five files; two additions | `size` | ADDITIVE (`2 modules named (api, report), limit 1`); FULL; ADDITIVE; ADDITIVE; ADDITIVE naming the path; ADDITIVE (MEDIUM with `--medium`); ADDITIVE |
| AC-2051e | REQ-2051 | assert | `No new route, without a new dependency`; docs and a test only; one file with `--solo`; `Size hint: SOLO` beside a source file; nothing named | `size` | SMALL with no additions or signals; SOLO; SOLO (SMALL without the flag); SMALL (rule 1); SMALL with the floor reason |
| AC-2051f | REQ-2051 | assert | a brief file with `Human: none` | `--brief --json` | track, human `none`, load, files, modules, hint; no argument, a missing file, an unknown flag exit 2; `size-task` and its lib are in the `pipeline` group |
| AC-2052a | REQ-2052 | assert | `skills/smart/build-module-pipeline.md` | read | `name: build-module-pipeline`, the full skill's description, under 80 lines and 6 KB |
| AC-2052b | REQ-2052 | assert | the same | read | names `scripts/size-task.mjs --brief`, `SIZE: <track> — <reason>`, the three playbooks, "Read one of them, not two", "The size is a floor", REQ-2023, REQ-2003; at least four `references/` links, each a file in `skills/references/` |
| AC-2052c | REQ-2052 | assert | the same | read | the foreground rule, `Human: none`, `Track:`, `Phases:`, "Stage files by name", "One run per session", protected path, oracle entry, the one-seat rule with `features.sessionBuilds` and `features.soloTrack` |
| AC-2053a | REQ-2053 | assert | the two track playbooks | read | each names `track-check.mjs --since <base>`, `bite-check.mjs --since <base>`, `commands.typecheck`, `commands.tiers`, `Track:`, `Phases:`, `full-pipeline.md`, `ESCALATE:`, `WEAK:`, the report template, one run per session; small names `features.sessionBuilds`, `features.soloTrack`, rule 1; medium names both auditors, the exclusion of the other two, `features.mediumTrack` |
| AC-2053b | REQ-2053 | assert | the full skill and the playbooks | read | the skill names both playbooks and `size-task.mjs --brief`; each playbook names `sizing.md` |
| AC-2054a | REQ-2054 | assert | a fresh project | `unpack --tool claude-code --smart` | the output says `smart: size first`; `SKILL.md` is the router with `name: build-module-pipeline`; `full-pipeline.md` has no frontmatter and holds `## Run it` and the close-out; both track playbooks are under `references/`; the lock has `install.smart: true` and the companion file; every router link resolves |
| AC-2054b | REQ-2054 | assert | that project | `upgrade`; then `upgrade --no-smart --force` | the first repeats the router and `smart: true`; the second installs the full skill, `smart: false`, and names `full-pipeline.md` as stale |
| AC-2054c | REQ-2054 | assert | a fresh project | `unpack --tool generic --smart` | `.builder/playbooks/build-module-pipeline.md` is the router; `.builder/playbooks/full-pipeline.md` holds `## Run it`; the references include `track-small.md` |
| AC-2054d | REQ-2054 | assert | a fresh project | `unpack --tool claude-code,generic --smart --lean --tools pipeline`; a plain `unpack` | both companion files exist and map to `pipeline`; the plain install has no companion file, `smart: false`, the full skill |
| AC-2055a | REQ-2055 | assert | a smart lean install and a full lean install | `prefix-check` | smart: `smart: true`, prefix under 8 KB, `full-pipeline.md` and `track-small.md` under `references`, a `smart:` line; full: `smart: false`, a prefix over four times the smart one, no `smart:` line |

## Expected effect and measurement

Written before the run. Benchmark batch `fifth-01` on the third bed (T35 to T44, seeds 1 to 5), three arms: B (plain
CLAUDE.md, reused from third-01), E (the default install, reused from fourth-01: 49 of 50 at 1.05 USD) and E-smart
(`unpack --smart`, the default seat set; not `--lean`, which failed its keep rule in fourth-01 at 45 of 50 and 1.31
USD). Prefix before the run (`prefix-check`, 23 Dec, this container): E 40,155 bytes; E-smart 6,790, plus the one
playbook each run loads (3,726 SMALL, 4,025 MEDIUM, 37,900 full).

| Change | Expected | Keep rule |
|---|---|---|
| REQ-2051 | the `SIZE:` track agrees with the final `Track:` of the report in most cells; a disagreement is an escalation, never a de-escalation | agreement at or above 80 percent of cells; 0 cells where the final track is lower than `SIZE:` |
| REQ-2052, REQ-2053 | SMALL and MEDIUM cells read the router and one playbook (two kit files), never the full playbook | at or under 1 kit instruction file read per cell beyond the router and its playbook (transcript file reads) |
| REQ-2054, REQ-2055 | the fixed cost on the cheap task kinds falls with the prefix: E-smart under E on cost per run, solved rate held | E-smart solved at least 49 of 50; E-smart cost per run at most 0.9 times E (1.05 USD), and at most 1.3 times arm B (0.75 USD); at least 45 of 50 reports open with `Track:` (fourth-01 arms: 16 to 25 of 50) |

## API contract

No API contract — the module is one script, one flag, three skill files and a measure.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | the module adds no decision rule an oracle must apply | dropped — no oracle entry is needed |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| AM-14 | pipeline-sizing REQ-2003, "the track is a floor" | unchanged; `size-task` gives the floor before the first dispatch and `track-check` measures it after the builder returns | D175 |
| AM-15 | pipeline-cost-5 REQ-2040, the `references` group | on a smart install the group also holds `full-pipeline.md` | D176 |
| AM-16 | toolkit-unpack-groups, the default install | unchanged; `--smart` is a named choice, not the default | D178 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why a pattern reader and not a model call to size the brief? | REQ-2051 | A model call costs a turn before the first dispatch, cannot be tested without a model, and reads the same brief the orchestrator reads. The reader is free, deterministic and testable; the orchestrator's own reading and `track-check` stay the correction. Answered 23 December 2026 under the autonomy mandate. |
| Q-2 | Why does nothing named give SMALL and not a question to the person? | REQ-2051 | The size is a floor (REQ-2003): a run that starts low and escalates loses nothing, because the diff becomes the planner's context. A run that waits for a person is the stalled run D137 removed. Answered 23 December 2026 under the autonomy mandate. |
| Q-3 | Why keep the full skill whole as a companion instead of splitting it into phase files? | REQ-2054 | The full tracks read the whole text in order, and its reference pointers already load detail on demand. A split would be a rewrite of a 399-line file with no measured gain for FULL runs, where the prefix is a small share of the cost. The gain is on SMALL and MEDIUM, and the router gives it. Answered 23 December 2026 under the autonomy mandate. |
| Q-4 | Why not make `--smart` the default now? | REQ-2054 | The evidence rule: a default changes after the measurement. The router drops text a FULL run needs until it loads the companion; the keep rule checks that the solved rate holds. Answered 23 December 2026 under the autonomy mandate. |

## Decision log

Kit decision ids continue the kit's own sequence (D174 was the last, `specs/accounts-usage-2.spec.md`).

| Id | Decision | Why |
|---|---|---|
| D175 | `size-task`, a free check: the track a brief supports before its diff exists, from the brief's hint lines, its phrases and the files it names; nothing named is SMALL. | The run must choose what to load before the first dispatch; `track-check` needs a diff. The size is a floor, so the cheapest answer the evidence supports is the safe one. |
| D176 | The smart router loads one playbook per size; the full pipeline stays whole as `full-pipeline.md` beside it, counted as loaded on demand. | The skill is 95 percent of the prefix; a SMALL run uses a tenth of it. One router and one playbook per run cut the SMALL prefix from 39 KB to under 10 KB without touching the full tracks' text. |
| D177 | The small and MEDIUM steps are steps-only files under `references/`, installed in every install, pointed at from the full skill. | The reasons already live in `sizing.md`; a steps file is what a run executes. Installing them always keeps one reference set for both skills and lets the full skill point at them. |
| D178 | `--smart`: a named install choice, recorded in the lock, repeated by `upgrade`; not the default until fifth-01 reads at or under the keep rule. | The project rule: an unmeasured change ships off. The flag lets the arm run. |
| D179 | `size-task` reads no profile; the orchestrator passes `--medium` and `--solo` as it does for `track-check`. | D145 set the shape: a free check stays free, and the orchestrator reads §16 anyway. |
