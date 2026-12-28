# Spec — progress-report: one HTML page for the whole pipeline

Module: progress-report
Status: drafted under the autonomy mandate of 16 November 2026; George asked for the page on 28 December 2026
("Kit should generate a html progress report with modules, progress and what is running and what is pending in
pipeline, and status of pipeline and its flow") and gave the standing OK to build and merge at 09:27Z

> Lane C1 of the version 3 plan (https://claude.ai/artifact/WsHEkm98o7a98AnoEvm6Wt, REQ-2087). It adds to the board
> tooling of `specs/capacity-reporter.spec.md` (the progress reporter, REQ-1601 to REQ-1618) and to `board-render`.
> Maintainer-only; it does not ship.

## Intent

`board-render` writes one page per module board: its run, gates, findings, phases, rows, steps, files and seat
costs. `board-progress` recomputes one board's progress block. `board-watch` re-renders stale pages during a run.
The progress reporter (`features.reporter`) sends a text report to a channel. No page shows the project as a whole:
which modules exist, how far each one is, which seats and lanes run now, what the pipeline does next, and the flow
the active track follows. A person who comes back after an hour reads five module pages and the orchestrator state
file to answer those questions.

One command writes one page that answers them. The page reads the records the kit already writes and nothing else.
It writes one file and reads everything else. The markdown boards stay the truth, and the page says so.

## Scope

- In: `run progress-report` (REQ-2087) · `scripts/lib/progress-report.cjs` · the `board-watch` re-render behind
  `features.progressReport` · the key in the registry and the template · FEATURES, GUIDE · the fixture project of five
  modules under `tests/fixtures/progress/`.
- Out: a change to the module pages or to `board-render` · a hook (the `board-render.cjs` hook stays as it is;
  `board-watch` is the mechanism) · a published copy of the page (the live page of EXPERIMENTS §1 is a different
  thing) · a measurement (the page is a reader; it changes no run) · cost figures (they are the module page's).

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/`, the `.mjs` entry over it.
- The page loads no stylesheet, script, font or image from anywhere. It opens from `file://` offline.
- A source that is absent renders as absent: an em-dash or a sentence that names the missing record. Never a zero,
  never an empty cell, never "clean".
- Record content is data. It becomes text on the page, never markup.
- The command runs with or without `features.progressReport`. The key decides one thing: whether `board-watch`
  re-renders the page on a sweep.
- `board-watch` never fails a run over the page: a render error is one stderr line.
- The page is written only under `<paths.boards>/` (or `--out`). Nothing else is written.

## Actors

| Actor | Source |
|---|---|
| the command | scripts/progress-report.mjs |
| the report library | scripts/lib/progress-report.cjs |
| the watcher | scripts/board-watch.mjs |
| the profile registry | scripts/lib/profile.cjs, PIPELINE_PROFILE.template.md |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2087 | `run progress-report [--open] [--out <path>] [--json] [--root <dir>]` writes `<paths.boards>/progress.html`, one self-contained page with no external stylesheet, script, font or image. Section 1, Modules: one row per board under `<paths.boards>/` (not `_*`, not README), with its key, title, track, progress bar from the Status column, open rows, blocking findings (open `BLOCKER` findings of its run log) and a link to its rendered board page when it exists. Section 2, Running: every seat that runs now (a `step` with a running status in an open run log) with its seat, model, module, phase, start time and elapsed time, and every orchestrator lane in `LAUNCHED`, `STALLED` or `MERGING`. Section 3, Pending: the next phases of each open run in flow order, the lanes in the merge queue and the lanes that wait for a slot, and the modules of the gate queue with the phases they owe. Section 4, Pipeline status: per run log the active track, the run state or verdict, the last gate, the hand-back verdict (`handback.json`) and the report-gate state (`report-gate.json`); per orchestrator run its approval, pause and lane counts. Section 5, Planned flow: one inline SVG of the twelve pipeline phases for the active track, each phase `done`, `running`, `passed` (before the furthest recorded phase, no step logged), `pending` or `skipped` (not on the track), with the seats involved. A source that is absent renders as absent, never as zero. The footer says the markdown boards are the truth. With `features.progressReport` on, `board-watch` re-renders the page on every sweep that finds it older than a board, a run record, the gate queue or an orchestrator state file. The key defaults to `off`; the command runs with or without it. | the command, the report library, the watcher, the profile registry | behaviour | George, 28 Dec 2026 08:57Z; D222 |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2087a | REQ-2087 | assert | the five-module fixture | `run progress-report` | exit 0; `tasks/progress.html` exists, starts with `<!doctype html>`, has no `<link`, no `<script src`, no `<img`, no URL; the five sections are present; the footer names the boards as the truth. `--out` writes elsewhere; `--json` prints the data and writes no page; an unknown flag or a flag without its value exits 2 with the usage line |
| AC-2087b | REQ-2087 | assert | the five-module fixture | the model is read | five rows in key order with track, percent, open rows, blocking count and run state as the fixture says; a board without a run log has blocking `—`, never 0; a rendered `<key>.html` beside the board is linked |
| AC-2087c | REQ-2087 | assert | the fixture at 10:40Z on its run day | the model is read | two running seats (security-auditor on `model-strong`, P4, 30 m; module-builder with no model, `—`, P2, 38 m) and one launched lane (`batch-1/lane-a`, 1 h 10 m); a closed run and a DONE step run nothing and the section says "Nothing runs now" |
| AC-2087d | REQ-2087 | assert | the five-module fixture | the model is read | the FULL run's next phases are P5, P6, P6.5, P7 and the FIX run's are P3, P6 (orchestrator), P7; the merge queue head and the PLANNED lane are listed in that order; the gate queue's lite module owes P4 to P7; with no open run, no orchestrator and no queue each table says so |
| AC-2087e | REQ-2087 | assert | the five-module fixture | the model is read | per run log: track, state or verdict, last gate with figure, hand-back `refused` with its reason, report gate `rowBlocks: 1`; a run without the two records shows `—` twice; a `PAUSE` file reads PAUSED; a corrupt and an unknown log line are counted on the row |
| AC-2087f | REQ-2087 | assert | the five-module fixture | the page is rendered | exactly one `<svg class="flow"`; the FULL run of `orders` shows P0, P0.5, P0.7 and P3b `passed`, P1 to P3 `done`, P4 `running` with both auditors named, P5 to P7 `pending`; with that run closed the FIX run is active and its seven off-track phases are `skipped`; with no run every phase is `pending` |
| AC-2087g | REQ-2087 | assert | projects of zero, one, five and fifty modules | `run progress-report` or `write()` | zero: exit 0, every section says what is absent, no `0%` on the page; one: one row at 17 percent, no status row; fifty with ten open runs: fifty rows, ten seats, the render under 1 s |
| AC-2087h | REQ-2087 | assert | the fixture with the key on, then off | `board-watch --once` three times | on: the first sweep writes the page, the second does not, a board edit or an orchestrator state write after the render does; off: the watcher leaves the page alone and the command still writes it |

## Expected effect and measurement

No measurement. The page is a reader; it changes no run and no seat. The one pinned figure is the render time:
under 1 s on a fifty-module project with ten open runs (AC-2087g, `tests/progress-report.test.mjs`).

| Change | Expected | Pass line |
|---|---|---|
| REQ-2087 | one page answers "where is the pipeline" for the whole project | `run progress-report` on an installed project writes `<boards>/progress.html` with the five sections |

## API contract

No API contract. One new file, `<paths.boards>/progress.html`, written by the command and by `board-watch` only.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| none | — | `board-watch` gains one more thing to render; its rules (never fatal, renders only what is stale) are unchanged | — |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why does a phase before the furthest recorded one read `passed` and not `pending`? | REQ-2087 | The orchestrator's free checks (P0, P0.5, P0.7, P3b) log no step as a rule; a FULL run at P4 with those four listed as pending would say the run goes backwards. `passed` says the run went by them and no step was logged, which is what the record holds. Answered 28 December 2026. |
| Q-2 | Why is the page written under the boards folder and not the runs folder? | REQ-2087 | The module pages live beside their boards, and the page links to them with a relative name. The runs folder is gitignored and per module. Answered 28 December 2026. |
| Q-3 | Why a `passed` state and no seat model from the profile when a step carries none? | REQ-2087 | A model the page infers from a tier is a claim the record does not hold; the module page reads the model from the harness transcript, and this page shows what the run log says or an em-dash. Answered 28 December 2026. |
