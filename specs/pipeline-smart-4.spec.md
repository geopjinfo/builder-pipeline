# Spec — pipeline-smart-4: the smart install leaves the kit

Module: pipeline-smart-4
Status: drafted under the autonomy mandate of 16 November 2026; the pre-registered rule George accepted on 24 December 2026 (D201) read on 25 December 2026 (D202)

> The ninth round of cost work. It closes `specs/pipeline-smart.spec.md` REQ-2052, REQ-2054 and REQ-2055 and the
> router parts of `specs/pipeline-smart-2.spec.md` and `specs/pipeline-smart-3.spec.md`. Maintainer-only; it does not ship.

## Intent

The smart install (`unpack --smart`) made the pipeline skill a short router that sized the task and loaded one track
playbook. Three batches measured it on the third bed: fifth-01 (46 of 50, 1.44 USD), sixth-01 (47 of 50, 0.89 USD)
and seventh-01 (46 of 50, 0.91 USD). The rule written before sixth-01 and seventh-01 read the pooled 100 cells once:
solved 93 against the bar of 96, cost 0.86 of the default install. A pooled solved miss removes the router and the
flag and keeps what carried the gains (EXPERIMENTS §31, D201, D202). This spec is that removal.

What stays: `size-task` and its `Track:` line, the four track playbooks (`track-small.md`, `track-medium.md`,
`track-fix.md`, `track-additive.md`) that the pipeline skill points at from Phase 0.5, bite-check per test case, the
derived test command, the hand-back refusal of a `WEAK:` line, `test-edit-check` and the report gate. None of them
needs the router.

## Scope

In: `cli.js` (the flag, the lock field, the companion file), `skills/smart/`, `scripts/lib/tool-groups.cjs`,
`scripts/lib/prefix-check.cjs`, `scripts/lib/size-task.cjs`, the playbooks' provenance lines, the docs, the tests
that read the router.

Out: the default skill's text and its 400-line cap; the track playbooks' steps; the benchmark arm scripts (the
benchmark repository keeps `arms/E-kit-smart-3.sh` as the record of what ran).

## Requirements

| Id | Requirement |
|---|---|
| REQ-2065 | The kit has no smart install: `skills/smart/` is gone, `unpack` and `upgrade` take no `--smart`, the lock record has no `smart` field, no install writes `full-pipeline.md`, `prefix-check` reports no `smart` state, and `size-task` names the pipeline skill as the load for FULL, PLATFORM and RULINGS. `unpack --smart` stops with an error that names EXPERIMENTS §31; `--no-smart` is accepted once more and does nothing, so an upgrade written for the old flag still runs. |

## Acceptance criteria

| Id | Req | Kind | Given | When | Then |
|---|---|---|---|---|---|
| AC-2065a | REQ-2065 | assert | a fresh project | `unpack --tool claude-code --smart` | exit 1; stderr names `--smart`, `EXPERIMENTS.md §31` and `D202`; nothing is installed |
| AC-2065b | REQ-2065 | assert | a fresh project | `unpack --tool claude-code --no-smart`, then `upgrade --tool claude-code` | exit 0 both; the skill is the full skill (`## Run it`); no `full-pipeline.md` beside it or under `.builder/playbooks/`; the lock's `install` record has no `smart` key |
| AC-2065c | REQ-2065 | assert | the default `--lean` install | `prefix-check.measure`, `render` | the result has no `smart` key; no line starts with `smart:`; `references` lists the four track playbooks and no `full-pipeline.md` |
| AC-2065d | REQ-2065 | assert | `Track: FULL`, `Track: RULINGS` | `size-task` | `load: the pipeline skill`, exit 1; SMALL, MEDIUM, FIX and ADDITIVE loads unchanged |
| AC-2065e | REQ-2065 | assert | the kit tree | read every shipped text (`cli.js`, `scripts/`, `hooks/`, `skills/`, `agents/`, `adapters/`, `README.md`, `GUIDE.md`, `USAGE.md`, `FEATURES.md`, `UNPACK.md`) | no `--smart`, `skills/smart/`, `full-pipeline.md` or `smart router`; the ledgers (`EXPERIMENTS.md`, `DECISIONS.md`, `CHANGELOG.md`, `specs/`) keep the history |
| AC-2065f | REQ-2065 | assert | `skills/smart/` | exists | no |

## Expected effect and measurement

None to measure: the default install does not change (fourth-01 to seventh-01 read it at 1.05 USD and 50 of 50 on
this bed). The installed byte count falls by the router (6,143 bytes). The next prefix measurement, if any, is a
SMALL bed where the prefix is the whole bill (EXPERIMENTS §31).

## Amendments to earlier specs

| Id | Spec | Change |
|---|---|---|
| AM-26 | pipeline-smart (REQ-2052, REQ-2054, REQ-2055) | closed by REQ-2065; the acceptance tests that read the router are removed, the size-task tests stay |
| AM-27 | pipeline-smart-2 (AC-2058b, AC-2061a) | the router assertions are removed; the FIX playbook is compared with the skill text instead of the companion file |
| AM-28 | pipeline-smart-3 (REQ-2062 AC-2062d, AC-2063b) | the router's verbatim-brief rule leaves with the router; the ADDITIVE playbook is checked on the default install alone |

## Decision log

| Id | Decision |
|---|---|
| D202 | Pooled reading of sixth-01 and seventh-01: solved 93 of 100 against 96, cost 0.86 of E and 1.21 of B. Under D201 the router, `full-pipeline.md` and `unpack --smart` leave the kit; the track playbooks, `size-task`, bite-check per test case and the hand-back refusal stay. |
| D203 | `--smart` stops with an error rather than falling through to the default install, so that a script written for the old flag fails loud; `--no-smart` is a no-op for one release so an upgrade written for the old flag still runs. |
