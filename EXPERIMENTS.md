# EXPERIMENTS — shipped, not proven

> **Commands.** Written for the npm-package install: a kit script runs as `npx --no-install builder-pipeline run <name>`. With the
> kit copied in as a `builder/` folder ([`UNPACK.md`](UNPACK.md)), run it from the project's `scripts/` copy with Node.

Every item here is in the pack because it has a reasoned case and a way to measure it — and none has
been measured on enough runs to earn a place in the default pipeline. Each entry says what ships,
how to switch it on, the **exact measurement** that promotes or removes it, and what it risks.

**Two kinds.**

- **Experimental** (`experimental-off` by default). Off until you opt in. Any experimental *files*
  (persona, tooling) are installed only by `unpack --experimental` (see `UNPACK.md`); then set the
  feature to `experimental-on` in `PIPELINE_PROFILE.md` §16. While it is on, its measurement is owed.
- **Unmeasured** (`off` by default since 2.0.0, REQ-1403). The mechanism is cheap and the reasoning
  sound, but the §19 recorded run did not measure it. Set the feature to `unmeasured` to switch it on;
  every report then says the benefit is unmeasured.

**The rule for every entry.** A keep/stop call made on zero runs is the impression the entry exists
to replace. Record the call — keep, stop, or change a parameter — as a decision in `paths.decisions`,
with the numbers and the runs they came from, and update this file.

`npx --no-install builder-pipeline run features` prints the current state of each, with its decision beside it. `npx --no-install builder-pipeline run experiments`
prints every section's decision, `--check` refuses a blank or an unsupported keep, `--matrix` prints the trial matrix,
and `--record <n> --row "| … |"` is how a scheduled run appends its measurement.

---

## 1. Script-driven run and a live page — `livePage` (experimental)

**What ships.** `npx --no-install builder-pipeline run board-render <key> --json` (one JSON document per board section,
split never truncated); `tooling/experimental/page-shell.cjs` (a read-only live page that reads those
documents; `npx --no-install builder-pipeline run experimental/page-shell <key>` writes it); `agents/experimental/page-keeper.md` (a read + shell + publish seat that refreshes the
page and never writes). The pipeline skill itself is unchanged: a script-driven run replaces the
orchestrator's P2 → P6.5 turns with a workflow script that dispatches the same seats, with
schema-checked outputs and the same FIX loop.

**Opt in.** `unpack --experimental`, then `features.livePage.state: "experimental-on"`. *Claude Code
only* — it needs workflow scripts that the user explicitly opts into, and the hosted-page runtime
with a data store; see `adapters/claude-code.md`. Other harnesses: the rendered board file is the
page, and there is nothing to switch on.

**Measurement.** One ADDITIVE run. Its first scripted step probes that a script-dispatched seat
actually receives the publish tool; if not, the refresh becomes an orchestrator step at each phase
gate, and those orchestrator turns are counted. After P7, compare against a comparable skill-driven
run: cost (`npx --no-install builder-pipeline run cost-window --since <iso> --until <iso>` over each run's window), `FIX-n`
rows raised, and the verdict. **Promote** if FIX rows and verdict are no worse and cost is not higher.
**Remove** otherwise.

**Risk.** A page someone can edit is a second truth — the page must stay a projection, never written
back. Per-seat cost on a shared page is sensitive: show it only on an organisation-internal page,
labelled as derived at a named rate version. A script-driven run hides the orchestrator's judgement
between phases, which is exactly where loop-back decisions are made.

**Decision (2026-11-17).** not yet measured — no measurement: no ADDITIVE run has been made with the page on.

## 2. Graph seat trial — `graphTrial` (experimental)

**What ships.** `skills/references/graph-query.md` (the one query block) and an experimental pointer
to it in `module-planner`, `standards-auditor` and `invariant-auditor`. Each pointer says it applies
only when this feature is `experimental-on`. The block ends every dispatch with a
`graph: <calls> calls, <useful> useful, <dead_end> dead-end` line.
`tooling/experimental/graph-trial-report.mjs` (installed as `scripts/experimental/`) is the
measurement. It reads the harness's own transcripts, never the seats' accounting. Per session and
seat, it counts the index calls: Bash commands matching `callPattern`, split by subcommand. It shows
the seat's claimed return line beside that count and marks any mismatch. Seats outside
`graphTrial.seats` are the control group, and a control seat with calls is flagged. A renamed seat
silently moves into the control group, so keep `seats` equal to your installed seat names. Claude
Code transcripts only.

**Opt in.** `features.graph` configured (a working `check`), then `unpack --experimental` and
`features.graphTrial.state: "experimental-on"` with `callPattern` set. `callPattern` is a regular
expression over the Bash command, with backslashes normalised to `/`. Capture 1 is the subcommand.
Put in it only the subcommands the return line counts as calls. Resolve the block's placeholder
commands for your index tool first. A pointer with no runnable command measures nothing. After each
run: `npx --no-install builder-pipeline run experimental/graph-trial-report <sessionId>…`.

**Measurement.** Two runs with the trial on **and** a control group: comparable runs with it off,
where no graph instruction reaches the seats by any other route (the brief, the profile). For each
trial seat: graph calls, useful vs dead-end from the return lines, and mismatches between the
claimed counts and the harness's own records of the calls where it keeps them. Across the runs:
whether plan-grounding `FIX-n` rows (a brief or plan citing the wrong source) fall against the
control. **Promote** (useful, fewer grounding fixes) → give `module-builder` the pointer too.
**Remove** (not useful) → drop the pointers and any paid document embedding; keep the free code
re-sync, which costs nothing.

**Risk.** A derived index cited as the authority — the block forbids it, and a reviewer must still
catch it. Self-reported counts — hence the cross-check against the harness records.

**Decision (2026-11-17).** not yet measured — no measurement: no run with the trial on and a control group.

## 3. Builder on a mid-tier model with a strong advisor — `advisorBuilder` (experimental)

**What ships.** Nothing but this protocol. The builder seat and its tier are unchanged.

**Opt in.** `features.advisorBuilder.state: "experimental-on"` marks that a replay trial is under
way; the replay runs in its own session.

**Measurement — a replay A/B on a frozen run, never a live one.** An advisor setting may be
session-wide rather than per seat (on Claude Code it is: seats inherit the session's advisor, and
there is no per-seat field). Turning it on for the builder in a live run turns it on for every
strong seat, so no cost or quality change could be attributed to the builder. So: pick a finished run
whose P2 start commit and board rows are recorded. In a dedicated session, replay P2 twice from that
commit in isolated worktrees, dispatching only the builder over the same rows — once as the pipeline
runs it today, once on the mid-tier model with the strong model as advisor. Then run the same P3/P4
seats over both results and compare: `FIX-n` rows raised, defects caught, and builder cost
(`npx --no-install builder-pipeline run cost-window`). **Promote** only if loop-backs do not grow and cost falls.
**Remove** otherwise.

**Risk.** Quality lost in P2 surfaces as extra loop-backs in P3–P6, where it costs more than it
saved. A replay of one run is a small sample; say so in the decision.

**Decision (2026-11-17).** not yet measured — no measurement: no replay A/B has been run.

## 4. Role persona profiles from a permission catalogue — `personas` (experimental)

**What ships.** `tooling/experimental/persona-gen.mjs` + `persona.cjs` (installed as
`scripts/experimental/`). They write one profile per role column of the permission catalogue.

- **The generated half** sits between markers and is never typed: the role's keys, plus a
  seeded-login line from an optional JSON map.
- **The drafted half** — scope rules, separation-of-duties limits, abuse goals — keeps its text when
  profiles are regenerated. A profile that has lost its markers is refused, not overwritten.
- **`--check` fails** on:
  - a missing or stray profile;
  - a generated block that differs from the catalogue, naming each hand-added or dropped key;
  - login drift, or a stale key count;
  - a drafted bullet that does not match `citationPattern`.
- It refuses a catalogue with zero role columns.

**Opt in.** `unpack --experimental`, then set `features.personas`:
- `catalogue`, `out` and `citationPattern` are required.
- `keyColumn` / `labelColumn` take a header name or a 0-based index.
- Prefer an explicit `roleColumns` list. Inference, when it is `null`, takes every column that holds
  only the `grant` value, so an "active" flag column would pass for a role.
- `logins` is optional.

Set `state` to `"experimental-on"` and run `npx --no-install builder-pipeline run experimental/persona-gen`. Draft profiles
only for the roles a run touches, and add `persona-gen.mjs --check` to the run's gates. The
orchestrator attaches the touched roles' profiles to the `security-auditor` and `invariant-auditor`
dispatches.

**Measurement.** Two runs with the profiles attached. For each: actor-class findings (wrong actor,
reflexive acts, separation-of-duties breaks) and the two seats' tokens, against comparable runs
without. **Promote** only if actor-class findings rise without loop-backs growing. **Remove**
otherwise.

**Risk.** A profile is a derived summary — it **locates, never rules**. Drafting profiles for every
role with nothing measuring their effect ships unreviewed summaries into the seats that most need
primary sources.

**Decision (2026-11-17).** not yet measured — no measurement: no run with generated profiles attached.

## 5. Blocking mutation threshold — `mutationGate` (experimental)

**What ships.** The mutation **step** (`features.mutation`, P3, non-blocking — its score is a `gate`
event, logic survivors become tester rows, payload survivors become one row). No threshold ships, and
**the flag enforces nothing**: `features.mutationGate.state` is a recorded intent that `npx --no-install builder-pipeline run
features` reports, not a branch in `mutation-step.mjs`. Switching it on does not make the step block.

**Opt in.** Configure `features.mutation` and run the step. Switch
`features.mutationGate.state` to `"experimental-on"` only once the measurement below has produced a
threshold — and then a blocking branch still has to be written, with its own red test, before the
flag gates anything.

**Measurement.** After **two runs that logged a `mutation` gate event**, set a blocking threshold
from those measured scores, with **payload survivors counted apart from logic survivors** (the
threshold applies to the logic-only score: detected over detected plus logic survivors). If both runs
score high (roughly 85% or above), close this entry: the gate would not be needed.

**Sample run (2026-11, kit-internal, two small modules, not an adopting project).** Baseline scores
87.8% and 75.6%; after the step's own `LOGIC` and `PAYLOAD` rows were written as tests, 97.6% and 94.4%.
The lowest logic-only score at any point was 91.9%: 16 of the 22 survivors on the 75.6% run were
error-payload lines. A threshold on the overall score would have blocked that run over one assertion
type; a threshold on the logic-only score at 85% would never have fired. The remaining logic survivors
at the end were equivalent mutants (a regex anchor already guarded by `Number()`, a string literal
whose two values take the same branch), so the suite's ceiling was 94–98%, not 100%. Call recorded:
**keep off**. The non-blocking step produced the whole gain on its own. A second kit-internal sample (three freshly built
modules, 303 to 177 mutants each) scored 71.8%, 76.8% and 81.9% overall and 84.7%, 85.1% and 86.7% logic-only on
their first run: right at the 85% line, so a gate there would have blocked one of three first runs over 23 logic
survivors that the step had already turned into tester rows. An adopting project's two runs are still owed before
the entry is closed.

**Risk.** A threshold chosen before a measurement is a number nobody measured. In one adopting
project most surviving mutants were error-payload assertions, so a naive threshold would mostly fail
runs over one assertion type rather than over weak logic tests. The sample run above reproduced that
shape exactly.

**Decision (2026-11-17).** not yet measured — kit-internal samples only: logic-only scores 84.7% to 91.9% over five modules, two adopting-project runs still owed; the step stays non-blocking.

## 6. Builder batches — `builderBatch` (unmeasured, off by default since 2.0.0)

**What ships.** P2 dispatches the builder in batches of at most `features.builderBatch.rows` board
rows (default 5), a fresh dispatch each, the builder reading its rows through
`npx --no-install builder-pipeline run ledger-row board <key> <ROW…>`.

**Why it is on.** Every turn re-reads the whole context window, so the long tail of a dispatch that
has built many rows costs more per turn than a fresh dispatch's startup.

**Measurement.** *Before:* over a window of runs without batching,
`npx --no-install builder-pipeline run seat-peaks --since <iso> --until <iso> --seat module-builder` — median, p90 and max
peak context per builder dispatch, turns per dispatch — and builder cost per row from
`npx --no-install builder-pipeline run cost-window` over the same window. *After:* the next run whose P2 has more rows
than one batch, same commands over its window. **Keep** if the p90 peak **and** builder cost per row
both fall. Otherwise raise `rows` and say why, or set the feature `off`.

**Risk.** A batch boundary drops context the next batch must re-read. Rows that share a file split
across batches can conflict. Keep coupled rows in one batch.

**Decision (2026-11-17).** not yet measured — no measurement: no before/after window of `seat-peaks` and `cost-window` recorded; the §19 dry run did not exercise batches, so the feature is off by default (REQ-1403).

## 7. Narrow FIX lane — `fixLane` (unmeasured, off by default since 2.0.0)

**What ships.** In the loop-back, `FIX-n` rows are grouped by file area. Each group goes to its own
builder dispatch carrying only the `file:line` list, cites, minimal fixes and the tests to run — no
plan, no board history. `npx --no-install builder-pipeline run fix-rate [boards…]` measures the fix-of-fix rate: the share
of `FIX-n` rows that repair another `FIX-n` row of the same board. Its rule counts a row only when a
repair cue sits near the reference — a mere mention of another FIX row is not a repair.

**Why it is on.** Loop-backs are a material share of run cost, and a fixer that re-reads the whole
plan pays for context a localized fix does not need.

**Measurement.** Before the first use, record the baseline:
`npx --no-install builder-pipeline run fix-rate <boards>/<recent-run>.md …` over your recent run boards. After **two runs
that looped back through the lane**, run `npx --no-install builder-pipeline run fix-rate <boards>/<key1>.md <boards>/<key2>.md`.
**Keep** if the rate is at or below the baseline **and** loop-back cost did not rise
(`npx --no-install builder-pipeline run cost-window` over the loop-back phases). Otherwise set the feature `off` and
return to one whole-list re-dispatch with the plan.

**Read the rate against the board before you trust it — it under-counts in one specific way.** The
predicate only scores a repair when a repair cue sits near the referenced row's **id**. A fix row
that names the *artifact* it repairs — the spec file, the helper, the constant — rather than the id
of the row that introduced it scores **zero**, so a board whose real rate is well above baseline can
report `0.0%`. That is the worst available failure for this metric: it fails toward *keep*, silently,
on the exact evidence that should have retired the lane. Before any keep/drop call, hand-read the fix
rows once and ask of each whether it exists because an earlier fix row created the defect. If the two
answers disagree, the hand count wins and the predicate is the thing to fix first.

**A corollary for the whole file: a measurement that can only fail toward "keep" is not a
measurement.** Every experiment here is judged by a number; check which way each number fails before
you let it decide.

**Risk.** A fixer without the plan can fix the cited line and break an invariant the plan stated —
which shows up exactly as a rising fix-of-fix rate. A lane judged on zero loop-backs is not judged.

**Decision (2026-11-17).** not yet measured — no measurement: no baseline `fix-rate` recorded and no two loop-back runs; the §19 dry run had no FIX row (`fixLane: unmeasured`), so the feature is off by default (REQ-1403).

## 8. Split module pipeline — `liteSplit` (experimental)

**What ships.** Two skills and one script: `build-module-lite` (the playbook's steps 0–3 at full strength,
plus the free checks, then the module is queued `BUILT-UNGATED` and the run stops), `build-module-lite-gate-batch`
(every later phase — drift, the four auditors on each module's own diff, docs, ledger audit, review, the
behavioural gate, the release commit, close-out — over up to `cap` queued modules), and
`npx --no-install builder-pipeline run gate-queue`, which records each finished phase with the sha it was proven at and re-opens it
when that module's code moves afterwards. The bar does not move: nothing merges until the batch closes it `GATED`.

**Opt in.** Set `features.liteSplit.state` to `"experimental-on"`; tune `cap` (hard limit of open modules),
`trigger` (when to run the batch), and `ledgers` / `docsOnly` (extra path patterns the queue treats as
bookkeeping, or as docs that re-open no module phase). Off, `gate-queue` refuses and the lite skills do not run.

**Measurement.** Over **one full batch of at least `trigger` modules**, compare against the same number of full
runs: total orchestrator + seat wall clock (`npx --no-install builder-pipeline run cost-window`), fix rows per module
(`npx --no-install builder-pipeline run fix-rate`), and how many checks `gate-queue status` re-opened after a fix. **Keep** if wall
clock fell and fix rows per module did not rise; **stop** if late findings forced rework in modules built on top
of the flawed one more than once per batch. One real module has been through both halves so far — not a batch.

**Risk.** A defect found at the batch is found later than in a full run, so it can force changes in the modules
built after it; the cap bounds that blast radius. The queue's staleness rule is only as good as its path
rules: a bookkeeping path the profile does not declare re-opens proven phases (safe, slow), and a code path
wrongly declared as bookkeeping would keep a stale proof (unsafe) — declare `ledgers` narrowly.

**Decision (2026-11-17).** not yet measured — one module through both halves, not a batch; no wall-clock or fix-row comparison.

**Known gaps (deferred on purpose, each with a trigger).**
- *No live page for lite runs or batches.* A full run can project its board to a live page; a lite run and a
  gate batch have only the markdown board and `gate-queue status`. Build one only when a parallel lane reports
  it lost track of a lite run — before that, the need is a guess.
- *The batch is started by hand.* `gate-queue status` says when `trigger` is reached, but nothing starts the
  batch. Automate only after two hand-run batches have closed cleanly, and give the automatic start the same
  entry checks as a manual one.
- *The claims check re-runs every distinct test command a board cites.* On a multi-module batch that can cost
  most of an hour. The fix is to run each test config at most once per sha, or to accept a tier log already
  produced at the same sha — with a red test proving a stale log is refused. Do not change the checker while
  lanes are mid-run on it: that changes the rules under them.

## 9. Learned cost control on trial lanes — `tokenEconomizer` (experimental)

**What ships.** Nothing but this protocol. The plugin is third-party (microsoft/TokenEconomizer, Apache-2.0): it
prunes tools a repo's sessions never use, sends one redirect note when a turn is stuck in a failure loop, and can
inject repo facts confirmed over three sessions. It supports a fixed range of harness versions; check yours first.

**Opt in.** `features.tokenEconomizer.state: "experimental-on"`, then install the plugin at local scope **in the
trial lane worktrees only**, with micro-skills off. It is a dev-time tool: nothing of it ships to an air-gapped
host.

**Measurement.** First check the meter: `npx --no-install builder-pipeline run cost-window` over a recent week must price every
dispatch and name every seat. An `unpriced` count or an `unknown` seat means the rate table or the transcript
reader is behind, and no comparison is valid until it is fixed. Then take the baseline over two comparable lanes
without the plugin (`cost-window`, `seat-peaks`, `fix-rate`) and repeat over two lanes with it. **Keep** if cost
per lane fell and the fix-of-fix rate did not rise; check that pruning removed no tool a seat's `capabilities`
need. **Remove** otherwise.

**Risk.** A pruned tool a seat needs shows up as a seat that cannot finish, not as an error; the plugin's
one-command restore undoes it. A harness upgrade past the supported range leaves the plugin inert without saying
so, so pin the harness version for the trial.

**Decision (2026-11-17).** not yet measured — no measurement: the meter check and the two-lane baseline have not run.

## 10. Fresh-context plan review — `planReview` (experimental)

**What ships.** Nothing but this protocol. Between P1 and P2, a reviewer with **no project instruction files and
no conversation history** reads `plan.md` and the code it cites, and reports placement decisions left to the
builder, timing-dependent assertions, specs the plan changes without listing, and edits outside the lane's files.
On Claude Code the Elephant-Goldfish Model plugin's stage 9 (`implementation_readiness` + `codebase_details` +
`style`) does this; run it from the CLI, because an app-started session may not load a local-scope plugin.

**Opt in.** `features.planReview.state: "experimental-on"`. The review is read-only, so it may run on the credit
lane.

**Measurement.** One adopting project's trial on one finished plan, blind to its later records: 0 blockers and
10 majors, about 80 seconds and $7. It missed 4 of the 6 code and test fixes the auditors later raised, and caught
two gaps no seat recorded: a race asserted as one fixed code, and edits outside the batch row's files. The planner
and reviewer personas now check both, so the question this trial must answer is narrower: **does the review still
find gaps those checks miss?** Run it on the next three FULL-track plans, blind, from a directory holding only the
plan and every file it cites (code, specs, profile, ledgers, test tree, sibling plans). The builder marks every
decision the plan left open, as it is made, with a `GUESS:` comment in the code; at close-out, match the review's
findings against that list, the lane's `FIX-n` rows and the planner's unrecorded contract changes. **Keep** if,
across the three plans, the review named at least two-thirds of the `GUESS:` decisions, or at least one contract
drift per plan that the planner did not record, or prevented a FIX row the persona checks did not; **remove**
otherwise. (The earlier criterion, FIX rows alone, was retired after the sample run below: three well-formed plans
built green first and left nothing to prevent.)

**Sample run (2026-11, kit-internal: a four-module test service, not an adopting project).** Three FULL-track plans
written by `module-planner` (7, 8 and 10 rows; $1.27–$1.90 and 4–7 minutes each), each reviewed blind from a bare
directory holding only the plan, the code and the specs it cites, then built as written. The review cost $0.44–$0.69
and 87–120 seconds per plan (about a third of the planner's cost) and returned 17–26 findings. Every build was green
on its first run, so there was **no FIX row for the review to prevent** and the keep criterion above could not be
met; what the review did instead was name 22 of the 28 decisions the builder settled silently (helper exports for a
test seed, a clock that must move, detail strings, intra-operation ordering, fixture order for a permission matrix)
and four contract drifts the planner had made without recording them (a factory signature widened against the
"byte-identical" convention, an interface changed against the brief, a settable clock against "a fixed clock in
every test"). Two cautions from the run: the review context must include every file the plan cites (the profile,
the ledgers, the test tree, sibling plans) or a fifth of its findings are "the cited file is missing"; and a plan
whose close-out steps write ledgers outside the lane draws three findings per plan that are not defects. Call
recorded: **keep off**; the criterion as written measures FIX rows, and three green-first builds produced none, so
the next trial should also count the builder's silently settled decisions (mark each in the code as it is made, then
match the list against the findings).

**Risk.** A reviewer graded against a feature-spec standard over-corrects: on a rationale document, about half of
one trial's findings were dropped as the wrong standard. Give it the implementation-readiness standard only.

**Decision (2026-11-17).** not yet measured — kit-internal sample only: 22 of 28 silent decisions named and 4 unrecorded contract drifts over three plans, 0 FIX rows to prevent; three adopting-project plans owed.

## 11. Primary-seat lanes started by the orchestrator — `orchestrator.primaryLaunch` (unmeasured, off by default)

**What ships.** `features.orchestrator.primaryLaunch: "app-session"` lets the orchestrator start a primary-seat
pipeline lane as its own app session instead of asking the human to (`skills/orchestrator.md` §3,
`adapters/claude-code.md`). The brief's first step refuses to run without its skills.

**Measurement.** One batch with at least one primary-seat pipeline lane, against the last batch where those lanes
were started by hand: human interventions per lane (starts, unblocks), stalls, and the time from `LAUNCH` to
`LAUNCHED`. **Keep** if interventions fell and stalls did not rise; **remove** otherwise.

**Risk.** A session that silently lacks a plugin or hook runs the pipeline without its guards. The first-step
check exists for that; a lane that fails it is a stall, never a degraded run.

**Decision (2026-11-17).** not yet measured — no measurement: no batch with an orchestrator-started primary lane.

---

**§12–15 share one door.** Each sends a short excerpt to a cheap model (a Haiku-class subagent on the session's own
provider). Every payload goes through `scripts/lib/outbound-guard.cjs` (`npx --no-install builder-pipeline run outbound-check` from a
shell), so `features.outboundGuard` must be `on` before any of them is switched on. The guard refuses, and never
redacts: a denied file, a secret-shaped string, a value from `envFiles`, or a payload over `maxBytes` means NOT
SENT, and the step goes on without advice. A failed or timed-out call is also "no advice". None of the four may block
a phase, lower a review level, or stand in for a gate. A sending step to a provider other than the session's own is
a new data recipient, and that is the project owner's decision, recorded before the trial.

## 12. Ranked plain search when the index is stale — `rankedSearch` (experimental)

**What ships.** Nothing but this protocol. When the graph index check reports stale or missing (`graph` off, or
`index-check` not fresh), a locating seat's plain-search hits are ranked before it opens any: BM25 over the hit lines
first, and a cheap-model rank of the top 30 only when BM25 ties. The seat still locates first, then verifies by
reading; a rank is never a citation.

**Measurement.** Replay five locate questions from past runs whose answer file is known, with the index withheld.
Count reads until the answer file is opened, unranked against ranked. **Keep** if the median falls by at least a
third with no question missed. **Remove** otherwise.

**Risk.** A confident rank can hide the right file below the fold. The seat reads at least the top five before
concluding "not found".

**Decision (2026-11-17).** not yet measured — no measurement: no replay of the five locate questions.

## 13. Raise-only review-level hint — `riskHint` (experimental)

**What ships.** Nothing but this protocol. Before review dispatch, a cheap model reads the diff summary (paths and
hunk headers, not the diff body) and may answer `raise to FULL: <reason>`. Any other answer is ignored. It can never
lower a level the rules chose, and it is not a gate.

**Measurement.** Replay the last ten lanes, blind to their review records. Count the review findings a raised level
would have caught that the chosen level missed, against raises that found nothing. **Keep** if it would have caught at
least one finding for every three false raises. **Remove** otherwise.

**Risk.** Over-raising turns into cost. The ratio above is the stopping rule.

**Decision (2026-11-17).** not yet measured — no measurement: no replay of the last ten lanes.

## 14. Model-chosen order for the seeded walk — `walkPriority` (experimental)

**What ships.** Nothing but this protocol. In a seeded random walk across roles and routes (an HTTP behavioural
tier), a cheap model picks the order of the next ten candidate steps from their names only (role, route, last
status). The seed and every choice are written to a trace file beside the run, so the walk replays exactly without
the model. A finding that cannot be replayed from its trace is not a finding.

**Measurement.** Equal step budgets, three seeds each. Count distinct failures per 100 steps, random order against
model order. **Keep** if model order finds more distinct failures on at least two of the three seeds. **Remove**
otherwise.

**Risk.** The model may steer toward routes that already fail and away from new ones. Count distinct failures, not
total failures.

**Decision (2026-11-17).** not yet measured — no measurement: no three-seed comparison.

## 15. Advisory notes on prose rules — `ruleNotes` (experimental)

**What ships.** Nothing but this protocol. After an edit, a cheap model checks the changed hunk against the
project's written rules that no deterministic gate covers yet. It may append a one-line note to the rules backlog
(`features.rules`' scan list or the project's equivalent): rule id, file and line, one sentence. It never blocks and
never edits code.

**Measurement.** Over two lanes, a person marks each note true or false. **Keep** if at least two in three are true.
A rule whose true notes keep recurring is a candidate for a deterministic rule, and the note stops once that rule
exists. **Remove** otherwise.

**Risk.** A note that reads like a ruling may be acted on as one. The note says "advisory" in its text, and the
reviewer weighs it like any other unverified claim.


**Decision (2026-11-17).** not yet measured — no measurement: no two lanes with marked notes.

## 16. Review by auditor family — `familyReview` (experimental)

**What ships.** `features.familyReview`, default `experimental-off`. On, the plan split (`orch split`) assigns a
second reader to each lane. The second reader is a registry account (`features.accounts.accounts.<name>`) whose
worker `family` is not the writer's family and whose `tier` is at or above the writer's tier. The tiers are
`free < mid < strong`. An account with no `tier` is unknown and never qualifies. If no such account exists, the lane
has no second reader and the plan carries the reason line `familyReview: no second reader — no other-family account
at or above tier <x>`. The second reader reads the P4 findings as one list and writes its own review file. It never
replaces the reviewer seat (D14). The pipeline, the seats and the FIX loop are unchanged. Off, nothing of it runs:
the plan split is byte-identical with the key absent. Family diversity is not assumed to be the mechanism; the
measurement decides.

**Opt in.** Set `features.familyReview` to `experimental-on` in `PIPELINE_PROFILE.md` §16. Give each account a
`tier` and a `family`. Off, the reviewer reads the findings in dispatch order, as today.

**Measurement.** Three modules with the feature on and three comparable modules with it off. For each module
record: accepted findings per auditor family, reviewer loop-backs (`FIX-n` rows raised by the review pass), and cost
per task (`npx --no-install builder-pipeline run cost-window` over the review window). **Keep** if accepted findings rise, loop-backs do
not rise, and cost per task stays inside the module budget. **Drop** otherwise.

**routerHint (M8b, advisory).** `features.routerHint`, default `experimental-off`. On, the kit prints three lines for
a lane: an account suggestion (the pays order, the content class against the project visibility), a risk flag (a
content class the visibility refuses, a Full lane) and whether a second opinion is advised (the §16 second-reader
rule). It never changes a placement: a probability is not an exit code (D15). A call to a decisions-style API goes
through `features.outboundGuard`; a call that would send task text to an account whose data-recipient decision is
not in the decision log is refused with `E_DATA_RECIPIENT` first. Off, nothing of it runs. **What it must prove.**
Over ten lanes, record the suggested account against the account the rulebook placed, and the risk flag against the
lane's outcome (a `FIX-n` row or a merge revert). **Keep** if the suggestion matches the placement in eight of ten
lanes and every flagged lane had a finding. **Drop** otherwise. No measurement yet.

**Risk.** A second reader doubles the review cost of a lane. A family view can hide a cross-family defect: a security
finding that is also an invariant break is read once, in one list. The reviewer still reads every finding.

**Decision (2026-11-17).** not yet measured — no measurement: the second reader is built; no module has run with it.

## 17. Board loop on a throwaway project — `boardLoop` (planned, experimental)

**What ships.** `features.boardLoop` (M9): `npx --no-install builder-pipeline run board-loop` and `orch loop`. The orchestrator loops one brief through Stage 0 to Stage 5 on a
throwaway project without a person between the stages. The board stays the one progress surface.

**Opt in.** Set `features.boardLoop.state` to `experimental-on` in `PIPELINE_PROFILE.md` §16, on a throwaway project only,
with `features.boardLoop.promptFile`, `gate` and `maxPasses` filled.
The test bed is a small project of four to six aider polyglot exercises, each with its unit tests as the gate.

**Measurement.** Over one loop of every exercise, record: pass rate (exercises whose unit tests pass), cost per
exercise (`npx --no-install builder-pipeline run cost-window`, or `unmeasured` when the harness keeps no record), turns per stage,
timeouts, and silent failures (a stage that ended without a verdict and without an error). Write the numbers in
this section with the project commit sha. Promotion is the maintainer's call, made on these numbers.

**Measurements.**

| Date | Kit commit | Test bed commits | Account | Passes | Rows done | Pass rate | Cost (USD) | Turns | Timeouts | Silent failures | Stop | Note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-11-17 | 24ae3cd | 3e97890 → 606d88f | stub worker | 3 | 0/6 | 0% | unmeasured | 3 | 0 | 0 | no-progress | dry run of the machinery, no model |
| 2026-11-17 | accae92 | 5e4f866 → 500cfc8 | gateway lane (Sonnet-class through the local gateway) | 5 | 1/6 | 17% | 0.29 | 43 | 0 | 0 | consecutive-failures | 4 passes INCOMPLETE: the worker ran `cd … && cat …` and the exact allow list denied it; the prompt did not name the Read tools |
| 2026-11-17 | b5ba4e8 (prompt names the tools) | b5ba4e8 → 1fa2470 | gateway lane (same) | 6 | 6/6 | 100% | 0.33 | 48 | 0 | 0 | all-pass | one row per pass; 82 s wall time; six commits with the two trailers; `./gate.sh` passes all six afterwards |
| 2026-11-17 | 3bb2343 (integration branch, #28) | 7472eb9 → a5d7834 | gateway lane via `orch loop` (placement over the accounts registry) | 5 | 1/6 | 17% | 0.63 | 49 | 0 | 0 | consecutive-failures | orchestrator-driven (Run 3); 4 passes INCOMPLETE: the worker ran `cd <worktree> && ./gate-row.sh …` and a heredoc write through the shell, which the exact allow list denies; same prompt as the 6/6 run |
| 2026-11-17 | 57c55f2 (D69 hook) | 7472eb9 → c85b58e | gateway lane via `orch loop` | 6 | 5/6 | 83% | 0.37 | 56 | 0 | 0 | max-passes | orchestrator-driven (Run 4, D69): one pass INCOMPLETE on `cd ../.. && … 2>&1 \| tail -15; git rev-parse HEAD` (a `..`, a redirection and a second command: refused by design); then five rows in five passes; the cap of 6 stopped the loop with one row open |

**Risk.** A loop with no person between the stages can run on past a wrong plan. The timeout and the silent-failure
counts exist to show that.

**Decision (2026-11-17).** not yet measured — four model runs on one project: 1/6, 6/6 ($0.33), 1/6 ($0.63, orchestrator-driven, exact allow list) and 5/6 ($0.37, orchestrator-driven after D69, stopped by the pass cap); no wrong solution in any run. Promotion stays a person's call; a second project and a second account are owed before keep.

## 18. Remote lanes — `remoteLanes` (planned, experimental)

**What ships.** `features.remoteLanes` (M12): `orch remote add | preflight | place | launch | poll | cancel`. A lane runs on another machine over ssh, with the same brief,
board and worker adapter as a local lane.

**Opt in.** Set `features.remoteLanes.state` to `experimental-on` in `PIPELINE_PROFILE.md` §16, then add one machine with
`npx --no-install builder-pipeline run orch remote add` and run its preflight.

**Measurement.** One local lane and one remote lane on the same project and the same exercises. For each lane
record: pass rate, wall time from `LAUNCH` to the verdict, ssh failures (a connection that dropped or was refused),
orphaned workers (a worker process alive after the lane ended), and cost (or `unmeasured`). **Keep** if the remote
lane's pass rate is equal and it left no orphaned worker. **Drop** if ssh failures or orphans appear in more than
one run in three.

**Risk.** A worker that outlives its lane spends an account with nobody reading the result. The orphan count is the
stopping rule.

**Decision (2026-11-17).** not yet measured — no measurement: the feature is not built.

## 19. Recorded runs — the loop runner dry run and the 2.0.0 build (REQ-1402, REQ-1406)

**What this section is.** The record of every end-to-end run the kit made on a throwaway project, and of the build of
the kit itself. Each run names its id, its files, its cost (or `unmeasured`), its fix-rate line and its silent failures.
A number here comes from a file in the project Library, never from memory.

### Run 1 — the loop runner on the polyglot test bed (2026-11-17, dry run)

- Run id: `polyglot-testbed` (the board key; run log `.pipeline/loop/polyglot-testbed.jsonl`).
- Project: the throwaway polyglot test bed (six aider Python exercises, pytest gate), commit `3e97890` before the run,
  `606d88f` after it (one commit by the runner: `loop: T1 blocked after 2 failed passes`). Kit commit `24ae3cd`.
- Worker: the stub worker of the kit's own tests (`tests/fixtures/loop/stub-loop-worker.cjs`), so no model ran. This is
  a dry run of the machinery, not a measurement of a model. A run with a model on a ready account is owed and is a
  follow-up.
- Result: 3 passes, 0 of 6 rows done, stop `no-progress` (an identical diff hash three times: the stub wrote nothing).
  Row T1 was marked BLOCKED after its 2 failed passes; pass 3 moved to T2.
- Cost: `unmeasured` (the stub reports no `total_cost_usd`). Turns: 1 per pass, 3 in all. Timeouts: 0. Silent
  failures: 0 (every pass ended with a verdict and one run-log row).
- Fix-rate: `fixLane: unmeasured — no FIX row in 1 board(s); the fix-of-fix rate was not measured` (exit 3).
  `builderBatch` was not exercised.
- Library files (uploaded flat; the evidence set `evidence/polyglot-loop-dryrun-2026-11-17/` names them): `board.md`
  (the board after the run), `run.jsonl` (three pass rows), `progress.md` (the notes fed forward), `state.json`.

### Run 1b — the loop runner with a model on the polyglot test bed (2026-11-17)

- Run id: `polyglot-testbed`, two runs on the same board, both through the gateway lane (API credits through the local
  gateway, a Sonnet-class model; the account `gw` of the test bed profile, `pays: gateway`). Kit commits `accae92` and
  `b5ba4e8` (branch of #23).
- Run 1b-i: 5 passes, 1 of 6 rows, stop `consecutive-failures`, cost $0.29, 43 turns, 0 timeouts, 0 silent failures.
  Four passes ended INCOMPLETE: the worker ran a shell command (`cd … && cat …`) that the exact allow list denies, and
  REQ-604 makes a denied tool INCOMPLETE. The prompt had not named the Read tools. Test bed `5e4f866 → 500cfc8`.
- Run 1b-ii, after the prompt template named the Read, Grep and Glob tools and the one allowed shell command: 6 passes,
  6 of 6 rows, stop `all-pass`, cost $0.33, 48 turns, 0 timeouts, 0 silent failures, 82 s wall time. Six commits, each
  with `Builder-Account: gw` and `Builder-Requirement:`; `./gate.sh` passes all six exercises afterwards. Test bed
  `b5ba4e8 → 1fa2470`.
- Fix-rate: `fixLane: unmeasured — no FIX row in 1 board(s)` (a loop board carries no FIX rows). `builderBatch` was not
  exercised.
- Library files: `polyglot-loop-model-run1-2026-11-17-{board.md,run.jsonl,progress.md,state.json}` and
  `polyglot-loop-model-run2-2026-11-17-{board.md,run.jsonl,progress.md,state.json}`.

### Run 3 — the loop driven by the orchestrator on the polyglot test bed (2026-11-17, REQ-1406)

- Command: `npx --no-install builder-pipeline run orch loop tasks/polyglot-testbed.md` from the integration branch (`3bb2343`, #28), with
  `features.orchestrator` on. The orchestrator placed the loop through the accounts registry (`placeLoop`: the first
  account whose readiness assessment reads ready — the M3 placement fills that seam later), recorded the job in
  `loops.json` (kind loop, account `gw`, cap 6) and ran the same runner as Run 1b. Writer: the gateway lane (API
  credits through the local gateway). A loop board has no reader roles, so no second account took part; the Codex and
  Gemini lanes were ready but idle.
- Readiness: the account read ready through the key-file route (`accounts install` wrote its wrapper; the key file in
  the measurement's accounts home is a placeholder that nothing reads, because the gateway lane's real token lives in
  the devbox wrapper the worker shim starts). The run's `accounts-readiness.json` is in the Library.
- Result: 5 passes, 1 of 6 rows, stop `consecutive-failures`, cost $0.63, 49 turns, 0 timeouts, 0 silent failures,
  89 s wall time. Four passes ended INCOMPLETE on a denied shell command: the worker ran
  `cd <worktree> && ./gate-row.sh T<n> …` and, once, wrote a file through a shell heredoc; the exact allow list permits
  only the gate command as written. Same prompt as Run 1b-ii, which solved 6 of 6: the model's choice of shell prefix
  varies between runs, and the exact allow list turns that variance into failed passes. Test bed `7472eb9 → a5d7834`.
- Fix-rate: `fixLane: unmeasured — no FIX row in 1 board(s)`. `builderBatch` not exercised.
- Observation for the loop's next change (a person decides): the allow list could accept the gate command with a
  `cd <worktree> &&` prefix and pipes to `tail`/`head`, or the prompt could forbid `cd`; until then the pass rate of
  the loop depends on the model's shell habits, not on its solutions.
- Library files: `polyglot-loop-orch-run3-2026-11-17-{board.md,run.jsonl,progress.md,loops.json,accounts-readiness.json}`.
  The orchestrator writes `loops.json` for a loop job; there is no `events.jsonl` for a loop (that file belongs to a
  lane run), so `loops.json` plus the run log are the event record of this run.

### Run 4 — the orchestrator-driven loop after D69 (2026-11-17)

- Same command, board, account and prompt as Run 3; kit commit `57c55f2` (#23 with D69: the loop's pin carries the
  `lane-shell-allow.cjs` PreToolUse hook, which accepts the gate command with a `cd <own worktree> &&` prefix or one
  `| head/tail -n N`, nothing wider). Test bed `7472eb9 → c85b58e`.
- Result: 6 passes, 5 of 6 rows, stop `max-passes`, cost $0.37, 56 turns, 0 timeouts, 0 silent failures, 90 s wall
  time. Pass 1 ended INCOMPLETE on `cd ../.. && ./gate-row.sh T1 2>&1 | tail -15; git rev-parse HEAD`: a `..` segment,
  a redirection and a second command, each refused by design. Passes 2 to 6 solved one row each; the cap of 6 stopped
  the loop with one row (T6) open, so a cap of rows plus one would have closed the board.
- Against Run 3 (1/6, $0.63) on the same prompt: D69 turned the shell-prefix failures into passes without widening the
  shell; the one remaining refusal was a command the rule is meant to refuse.
- Fix-rate: `fixLane: unmeasured — no FIX row in 1 board(s)`. `builderBatch` not exercised.
- Library files: `polyglot-loop-orch-run4-2026-11-17-{board.md,run.jsonl,progress.md,loops.json,accounts-readiness.json}`.

### Run 2 — the 2.0.0 build itself (November 2026)

The 2.0.0 modules were built as device and cloud lanes of the project (one Claude session per module, on George's
accounts through the project threads), not through the kit's orchestrator. So there is no orchestrator run log and no
`events.jsonl` for the build; REQ-1406 is met honestly by this record, and an orchestrator-driven build run is a
follow-up once an account is ready on the device. The module pull requests, all drafts against the stacked bases at the
time of writing:

| Module | PR | What it adds |
|---|---|---|
| M0 | #6 | the accounts spec and decisions |
| M1 | #14 | the account registry |
| M2a | #15 | the readiness assessment |
| M3 | #22 | account placement |
| M6 | #16 | worker adapters |
| M9 | #23 | the loop runner above a board |
| M10 | #18 | the accounts command |
| M11 | #21 | wrappers, gateway and free accounts |
| M12 | #19 | remote lanes |
| A | #7 | EXPERIMENTS §16 to §20 and the decision rows |
| B | #8 | time to first value |
| C | #9 | false-positive rates |
| M14 | this PR | the evidence programme |

**Decision (2026-11-17).** not yet measured — one stub dry run, two model runs (1/6 then 6/6, $0.33) and two
orchestrator-driven runs (1/6 before D69, 5/6 after it, $0.37); the orchestrator-driven run of a build with lanes is owed.

## 20. Kit measurements — time to first value and false-positive rates (skeleton)

**What ships.** The default-on checks and the install path. These are not features to promote. This section records
how fast a new project gets its first result from the kit, and how often the default-on checks are wrong.

**Time to first value.** `scripts/first-value.mjs` creates an empty git repository in a temporary folder, installs
the kit from an npm pack of the checkout, runs `npx --no-install builder-pipeline inventory` and `npx --no-install builder-pipeline run claims-check --files`
there, and prints the wall time. The test fails above 300 s.

| Date | Commit | Node | Wall time (s) |
|---|---|---|---|
| 2026-11-17 | bf64f70 (branch of 36bfdc0, release 1.1.0) | v22.23.4 | 1.1 (pack 0.4, install 0.3, inventory 0.2, claims-check 0.2) on a Linux developer machine, npm cache warm |

**False-positive rates.** Each default-on check (`check-ledgers`, `claims-check`, `output-check`, `fix-rate`,
`inventory`) runs on three public repositories. A person classifies every finding as true or false. A check above
20% false positives is reported as a defect.

Run of 2026-11-17, kit at 36bfdc0 (release 1.1.0), Node v22.23.4, no `PIPELINE_PROFILE.md` in the repositories (default
settings). Repositories, shallow clones: `expressjs/express` 43fca52d, `fastify/fastify` 46797238, `pallets/flask`
49943b5a (three well-known, active projects in two languages, with no agent harness folders) and `ruvnet/claude-flow`
8cb2fbc7 (added because it has `.claude/agents`, `.claude/skills` and `.agents/skills`, so `inventory` has input).
Each check ran from the repository root with the kit's scripts. A finding is one printed violation, problem, item,
overlap or clash. One person classified every finding by hand against the file it names.

| Check | Input | Findings | False | Rate |
|---|---|---|---|---|
| `check-ledgers` | the 4 repository roots | 8 (LG-0 ×2 per repository: no registry file, no boards directory) | 0 | 0% |
| `claims-check --files --no-run-counts` | every `*.md` outside `node_modules`, 97 documents | 0 (no citation, retracted-phrase or owed-note problem; count claims come from a claims file, and none was given) | 0 | no finding to rate |
| `output-check plan` and `review` | each repository's README as the document | 68 (17 per repository: missing sections, missing tables, wrong title) | 0 | 0%, negative control only |
| `fix-rate <files>` | the same 97 documents | 0 (no `FIX-n` row) | 0 | no finding to rate |
| `inventory` | the 4 repository roots | 187 (4 mode calls, 181 items, 1 overlap, 1 clash) | 2 | 1.1% |

The two false `inventory` findings are both on `claude-flow`: `.claude/skills/dual-mode/README.md` listed as a skill
(the folder has no `SKILL.md`), and `.claude/agents/MIGRATION_SUMMARY.md` listed as an agent named "Migration
Summary" (the file is a note, not a persona). The one overlap (`security-auditor`, same name, wording score 0.079) and
the clash it raises are true. No check is above 20%. `claims-check` and `fix-rate` found nothing on these
repositories: their inputs are seat outputs and boards, which a project without a pipeline run does not have. A rate
for them needs a run on an adopting project's boards and claims file.

**Risk.** A rate taken on three repositories is a small sample. Name the repositories and the shas so the run can
be repeated.

**Decision (2026-11-17).** not yet measured — time to first value 1.1 s on one machine (limit 300 s); false-positive rates 0% to 1.1% over four public repositories (no check above 20%).

## 21. Capacity governor — `capacity` (opt-in, 2.1.0)

**What ships.** `features.capacity` (M15, spec `specs/capacity-reporter.spec.md` REQ-1501 to REQ-1516, D70 to D74,
D83): `npx --no-install builder-pipeline run capacity --once | --watch` writes `<orch root>/capacity.json`; `orch next`,
`gate-launch --resume` and the loop runner read it as one more min() term in the lane cap. It lowers only, never
stops a lane, and an unmeasured signal never binds. While the feature is off, nothing of it runs and the script
prints `capacity: not configured`.

**Opt in.** Set `features.capacity.state` to `on` and `perLaneMb` to this project's measured per-lane peak RSS. To
measure it, run one board loop with the feature on: the runner writes `passPeakRssMb` into each pass row of
`.pipeline/loop/<board>.jsonl`.

**Measurement.** Three figures from the loop runner's test project (the polyglot test bed: six aider exercises,
pytest gate, one gateway lane on an 8-core, 15 GB Linux host): the per-lane peak RSS, a recorded tick log where the
governor bound, and the count of false binds. A false bind is a tick where the record lowers the lane count while
every signal is inside its limit. **Keep** if the recorded run has no false bind and the bind releases when the
signal clears. **Drop** if a false bind appears or a hold does not release.

**Per-lane peak RSS.** 347 MB per lane. The template's `perLaneMb` note carries the same figure.

| Date | Kit commit | Sampler | Passes | `passPeakRssMb` per pass (MB) | Peak (MB) | Cost (USD) |
|---|---|---|---|---|---|---|
| 2026-11-17 | 9424344 (#31) | `ps -o rss= -p <pid>`, one process | 6 | 44, 44, 44, 44, 44, 44 | 44 — the gateway wrapper, not the worker (before-evidence) | 0.458 |
| 2026-11-17 | ec7ee78 (#39) | the pid's process tree, `ps -eo pid=,ppid=,rss=` | 6 | 276, 347, 303, 346, 347, 345 | 347 | 0.462 |

The first row is the wrapper caveat. A lane started through a gateway wrapper exposes the wrapper's pid, so a
single-process sample reads the wrapper (44 MB) and not the model worker. The tree sampler sums the pid and every
descendant. In each run, four of the six passes completed. Two passes exited because the lane-shell hook (D69)
refused a gate command with a pipe (`cd … && gate | tail`) or a second `cd`, and the retry passed. These exits are
the hook's correct refusals; the governor took no part in them. A narrower rule for a pipe to `tail` after the gate
is a follow-up candidate (D106), not a change in this release.

**Recorded tick log.** Trial T2, 2026-11-17: `capacity --watch` at `intervalSeconds` 15, `minFreeMb` 20000 on the
15 GB host (a limit the host cannot meet, set to force one bind), `maxLanes` 2, one board loop running.

| Tick | Time (UTC) | Record | Binding signal |
|---|---|---|---|
| 1 to 2 | before 16:35:33 | 1 of 2 lanes | accounts (one account ready) |
| 3 | 16:35:33 | 0 of 2 lanes | memory (free memory under `minFreeMb`) |
| 4 to 64 | 16:35:48 to 16:50:48 | 0 of 2 lanes, held | memory; the rise waits for `riseAfterTicks` |

The loop runner held before pass 3 (`capacity: 0 lanes (memory) — holding up to 60 min, reading again every 15 s`),
read the record 63 times over 931 s, and ran the pass when the record rose to one lane (`1 lane(s) — the pass runs
after 63 read(s)`). Its run log carries one row:
`{"kind":"capacity.hold","reads":63,"seconds":931,"binding":"rise-damping","ended":"pass"}`. The row named
`rise-damping` and not the signal that held. The fix in this release carries `heldBinding` through the damped ticks,
so the row now reads `"binding":"memory"`. False binds: 0. The bind at tick 3 followed a limit the host could not
meet, and ticks 1 and 2 bound on a true account count.

**Risk.** A reading that binds on a signal the host does not measure. The governor never binds on an unmeasured
signal (D72), and every line names the signal with its figure and unit. A dead watcher: a record older than
`ttlSeconds` is ignored, and the reader says so.

**Decision (2026-11-17).** keep — 347 MB per lane on the 8-core, 15 GB host; one forced bind at tick 3, held 62 ticks and released; 0 false binds in the recorded run.

## 22. Model summary of the progress report — `reporterSummary` (experimental)

**What ships.** `features.reporterSummary` (M16, D79) and `agents/experimental/progress-reporter.md`, installed with
`--experimental` only. While the flag is `experimental-on`, the orchestrator dispatches the persona once per report
interval; the reporter includes `summary.md` under `## SUMMARY (model)` only while the file is younger than one interval.
The report itself is built by code and is sent with or without the summary.

**Opt in.** `unpack --experimental`, then set `features.reporterSummary.state` to `experimental-on` with
`features.reporter` on.

**Measurement.** Over two weeks of reports on one project: the bytes of the SUMMARY section against the bytes of the
sections it summarises (the bytes row), the share of reports where the reader opened nothing else after the summary
(the suppression ratio row), and a person marks each summary true or false against the report (the summary criterion).
**Keep** if at least nine in ten summaries are true and the suppression ratio is above one half. **Drop** otherwise.

| Date | Kit commit | Reports | Summary bytes / summarised bytes | Suppression ratio | True summaries | Note |
|---|---|---|---|---|---|---|

**Recorded run, the reporter without a summary (REQ-1702).** Trial T3, 2026-11-17: `features.reporter` on,
`intervalMinutes` 1, `heartbeatEvery` 4, a loopback webhook, one board loop running, 47 minutes. The figures below
are the reporter's own bytes per report and its only-on-change suppression ratio. The summary criterion stays
unmeasured until a report carries a summary.

| Ticks | Sent | Full reports | Heartbeats | Alerts | Silent ticks | Bytes sent | Bytes per report | Bytes per heartbeat | Suppression ratio |
|---|---|---|---|---|---|---|---|---|---|
| 48 | 14 | 4 | 10 | 0 | 34 | 6089 | 435 | 150 | 34 of 48 ticks silent (71%) |


**Risk.** A summary read as the report. The section is labelled as a model's words, it is dropped when stale, and it
never carries a figure the report does not.

**Decision (2026-11-17).** not yet measured — 435 bytes per report and 34 of 48 ticks silent (71%) in one recorded run without a summary; no report has carried a summary yet, so the summary criterion has no measurement.

## 23. Dead code — `deadCode` (planned, experimental)

**What ships.** `features.deadCode` (M20, spec `specs/repo-hygiene.spec.md` REQ-1823 to REQ-1825, D91):
`npx --no-install builder-pipeline run dead-code`. ORPHAN for a source file under `roots` with an extension in `extensions` that no
other file imports and that is not an entry (package.json `main`, `bin`, `exports`, the test pattern, the `entries`
globs). The `baseline` is a ratchet bank (`scripts/lib/ratchet.cjs`): a new ORPHAN is REFUSED (exit 1), a removed one
shrinks the bank. STALE-TODO for a `TODO`, `FIXME`, `HACK` or `XXX` marker whose line is older than `todoDays` by
`git blame`, with the age in days and no author; reported, never failed. While the feature is off, nothing of it runs
and the script prints `deadCode: not configured`.

**Why it is an experiment.** Dynamic imports, framework conventions (a file loaded by a path the framework builds),
generated files and scripts a package.json `scripts` line runs by path are all imports the reader cannot see. Each one
is a false ORPHAN. The rate decides whether the check can ever gate.

**Opt in.** Set `features.deadCode.state` to `experimental-on` in `PIPELINE_PROFILE.md` §16 with `roots`,
`extensions` and `baseline` filled. Run `npx --no-install builder-pipeline run dead-code`. The first run with an empty bank REFUSES
every orphan; a person classifies each one and the true orphans are deleted, the false ones become `entries` globs.

**Measurement (written before the code, REQ-1825).** Run `dead-code` with an empty bank on two repositories:

1. the kit's own repository (`roots: ["scripts", "cli", "hooks"]`, `extensions: [".mjs", ".cjs"]`, the test pattern
   `\.test\.mjs$`), and
2. the loop runner's test project (the polyglot test bed of EXPERIMENTS §17, `roots: ["."]`, its own extensions).

A person classifies every ORPHAN as true (the file is dead) or false (something the reader cannot see loads it). The
ORPHAN false-positive rate is false ÷ findings. Record the kit commit, the project commit, the findings, the false
count and the rate per repository in the table below. STALE-TODO is reported only and is not rated.

| Date | Kit commit | Repository | Commit | Findings | False | Rate |
|---|---|---|---|---|---|---|
| 2026-11-17 | dc0079e | the kit itself, roots as written above, empty bank, no `entries` | dc0079e | 73 | 73 | 100 percent |
| 2026-11-17 | dc0079e | the kit itself, `entries` the layout implies (`scripts/*.mjs`, `scripts/*.cjs`, `cli/*.cjs`, `hooks/**`) | dc0079e | 5 | 5 | 100 percent |

**Classification of the kit run (2026-11-17).** Every ORPHAN is a file loaded by a path the reader cannot see: 58
command entries `cli.js` runs by a built path (`scripts/<name>.mjs`, `scripts/account-key.cjs`,
`scripts/readme-badges.cjs`), 4 `cli/*.cjs` modules `cli.js` (outside `roots`) requires, 11 hook programs Claude Code
and git run from settings, and 5 libraries loaded by `path.join` (`bash-cap`, `reanchor` from the hooks and `cli.js`;
`tool-groups` from `cli.js`; `router-hint`, `srt-check` from `profile.cjs` and `account-wrappers.cjs`). Zero true
orphans. STALE-TODO: none. The second repository is owed, and the polyglot test bed cannot serve it: the bed is Python
and the import reader (`specifiers` in `scripts/lib/deps-check.cjs`) reads `require` and `import` only, so every `.py`
file would be an ORPHAN by construction, not by measurement. The second repository is a JavaScript project other than
the kit (spec amendment DL-4).

**Keep rule.** Keep (promote to `off`, a feature a project may switch on) when the rate is under 10 percent on both
repositories. Drop when it is 10 percent or more on either. A rate on one repository alone is not a decision.

**Risk.** Two repositories are a small sample, and both are JavaScript. A project in another language gets its own
measurement before `experimental-on`.

**Decision (2026-11-17).** not yet measured — one of two repositories measured: on the kit 73 findings, 73 false (100 percent), and still 5 of 5 false after the entry globs; the keep rule needs both repositories and the second (a JavaScript project, DL-4) is owed. The kit's number already says the reader cannot gate a repository whose entries are dispatched by a built path; the recommended course when the second number is in is drop, or a reader that takes `package.json` `bin` dispatch and hook settings as entries before the experiment is run again.

## 24. Pipeline sizing — `track-check` (free check, unmeasured)

**What ships.** The `SMALL` track of the `build-module-pipeline` skill (`specs/pipeline-sizing.spec.md` REQ-2001 to
REQ-2010, D134 to D138): one builder dispatch for a change of at most 4 production source files in one module, the
orchestrator running typecheck and the tiers itself, the foreground dispatch rule, the unattended mode (`Human: none`)
and the `Track:` / `Phases:` report header. `npx --no-install builder-pipeline run track-check --since <base>` measures the limits
from git. None of it is a §16 feature: the limits are fixed numbers in the skill (D135), so there is nothing to switch
on and the measurement decides whether the numbers change, not whether the track exists.

**Why it is here.** The numbers 4 files and 1 module come from one benchmark pilot, not from a sweep. Too low, and a
small change takes the full pipeline for nothing; too high, and a change that needed an auditor goes without one.

**Measurement (written before the second run).** The kit benchmark runs the same five tasks (two to six files each,
hidden tests, three seeds) with the kit before this change (version 2.1.0) and after it, on the same model and lane.
Record, per arm: solved cells of 15, cost per run, wall minutes per run, tool calls per run, seats dispatched per run,
runs that ended in a wait for a person, and the track each run reported. Then the full batch (40 tasks, three arms).

| Date | Kit commit | Bed | Solved | Cost per run (USD) | Wall (min) | Seats per run | Waits | Note |
|---|---|---|---|---|---|---|---|---|
| 2026-11-18 | 2.1.0 (before) | pilot-01, 5 tasks × 3 seeds | 14 of 15 | 1.64 (0.17 to 8.03) | 4.9 | 0 in 8 runs, 1 to 2 in 5, 8 and 14 in 2 | 2 | no SMALL track; two runs waited on a waiver nobody could give |
| 2026-11-18 | 18677ff3 (after) | pilot-02-E, the same 5 tasks × 3 seeds, one subscription lane | 14 of 15 | 0.65 (0.14 to 1.10) | 3.7 | 0 in 4 runs, 1 in 10, 2 in 1 | 0 | tool calls 24 per run (was 48); 9 of 15 reports open with `Track: SMALL`, 6 with prose; 1 run blocked by the harness permission pin (E-T3-s3), 53 denied commands across 15 runs; one run wrote `Needs a human` and ended |

**Keep rule.** Keep the numbers when, after the change, no run waits for a person, the cost per run on the pilot
tasks falls below 1.00 USD with solved cells not below 14 of 15, and every report carries its `Track:` line. Raise the
file limit only if a run that escalated would have been solved as SMALL with the same evidence; lower it only if a
SMALL run ships a defect the hidden tests catch. A change to the numbers is a new decision row, with the run ids.

**Risk.** Five tasks of one shape (small backend changes in one TypeScript project) decide the first numbers. A project
with large files or deep module trees gets its own reading before the numbers are called general.

**Decision (2026-11-18).** not yet measured — two of the three keep conditions hold after the change (no run waited for a person; 0.65 USD per run against 1.64, solved 14 of 15 both times) and the third does not: 9 of 15 reports carried the `Track:` header and 4 runs dispatched no seat, so the header and the one-seat rule moved into the skill's run discipline and the full batch measures them again. The numbers 4 files and 1 module stay as written until that batch.

**Measured again (2026-11-19, full batch `full-01`, 15 tasks × 5 seeds, kit at 00f0a12, one subscription lane).** Arm E
on the five pilot tasks: 25 of 25 solved, 1.15 USD per run (median 0.65; 19 runs SMALL at 0.21 to 1.01, 4 runs
escalated to ADDITIVE at 3.71 to 4.64, 2 reports without a `Track:` line), no run waited for a person. Across all 15
tasks: 71 of 75 solved under the registered grading rule (75 of 75 under the D141 sensitivity rule of the benchmark),
1.42 USD per run, 72 of 75 reports with a `Track:` line, 56 SMALL runs at 0.45 USD mean and 16 ADDITIVE runs at 4.94
USD mean. Records: Library `benchmark/full-01/` (comparison.md, gaps.md, stats.json).

**Decision (2026-11-19).** keep — the SMALL track stays as written: it removed the waits, and a SMALL run costs 0.45 USD against
1.64 for the 2.1.0 pipeline on the same tasks. The keep rule's cost condition failed (1.15 USD on the pilot tasks against
the 1.00 limit) for one reason that is not the limits: 4 of 25 pilot-task runs escalated to ADDITIVE, and an ADDITIVE run
costs ten times a SMALL run. That is gap §25, which has its own measurement. The header rule reached 72 of 75 reports,
not all; §25 G3 carries the fix. The numbers 4 files and 1 module are not changed by this batch (D140).

## 25. Escalation cost — `mediumTrack`, `soloTrack` and the report template (experimental-off, measured first)

**What was measured (2026-11-19, benchmark `full-01`, 600 cells, arms A to J, Library `benchmark/full-01/`).** The kit
(arm E, 00f0a12) solved 71 of 75 cells against 74 of 75 for a bare agent and 75 of 75 for a plain `CLAUDE.md`; the
paired difference is no evidence either way (-0.040 [-0.160, 0.040] and -0.053 [-0.160, 0.000]). Cost per run was 1.42
USD against 0.12 and 0.13. On the three trivial tasks the kit cost 4.75 times the plain agent against a registered
claim of at most 2 times. Every arm, kit or not, solved 93 to 100 percent, so the bed did not separate the arms on
accuracy; it separated them on cost. The kit's cost has two parts, read from the `Track:` line of each report:

| Part | Runs | Cost per run (USD) | Tool calls | Wall (min) | What the bare agent paid on the same tasks |
|---|---|---|---|---|---|
| SMALL track | 56 of 75 | 0.45 (0.21 to 1.01) | 13 | 1.7 | 0.04 to 0.23 |
| Escalated to ADDITIVE | 16 of 75 | 4.94 (3.71 to 6.57) | 136 | 17.5 | 0.09 to 0.23 |
| No `Track:` line | 3 of 75 | 0.64 | 18 | 8.6 | |

The escalations were: a new migration (T8, 2 of 5 seeds), a new table (T9, 5 of 5), a new CLI report kind (T14, 2 of
5), a new field across the job queue (T11, 3 of 5), a five-file split (T5, 3 of 5), a new query parameter (T3, 1 of 5).
The same task escalated on some seeds and not on others, so the limits, not the task, decide the cost. Arms A and B
solved every one of these cells.

**The gap.** G1: a change that stays in one module leaves SMALL because it adds a migration, a table, a CLI kind or a
fifth file, and the ADDITIVE pipeline (four auditors, a board, a pack, a planner) costs ten times as much for the same
result on this bed. G2: the SMALL track itself costs 3 to 5 times a bare run on a one-line change; the seat is the cost.
G3: 3 of 75 reports had no `Track:` line although the rule is in the skill's run discipline.

**Proposed change (not in this release; experimental, default off until measured).** G1: a `MEDIUM` step between SMALL
and ADDITIVE, or wider SMALL limits that treat a migration, a table or a CLI kind inside one module as a reading in
the report rather than an escalation; one builder seat plus one auditor, no board, no pack. G2: a `SOLO` path for a
change the orchestrator can make itself (one or two files, no new behaviour), tiers run once. G3: the `Track:` and
`Phases:` lines move into the report template the orchestrator fills, so the rule cannot be skipped.

**Measurement (written before any change).** The benchmark runs arm E before and after on T3, T5, T8, T9, T11, T14
(G1) and on T1, T6, T7 (G2), same model, same seeds, one lane. Keep G1 when E's cost per run on the six tasks falls
below 1.00 USD with solved cells not below this batch and no new hidden-test failure; keep G2 when the E over B cost
ratio on the trivial tasks is at most 2 (the PT3 claim) with solved unchanged; keep G3 when 75 of 75 reports carry the
line. A bed where the bare agent fails some seeds is needed before any accuracy claim; that is a benchmark decision,
not a kit change.

**Risk.** Lowering the escalation makes a migration or a new table run without the auditors that exist for exactly
those changes. The measurement must include the security and migration auditors' findings on the escalated runs of
this batch before the step is widened; if those auditors found nothing on the 16 runs, the risk is small on this bed
and unknown elsewhere.

**What ships (2026-11-19, `specs/pipeline-cost.spec.md` REQ-2011 to REQ-2020, D142 to D145).** G1: `features.mediumTrack`
(`experimental-off`, `maxFiles` 6), a `MEDIUM` track between `SMALL` and `ADDITIVE`: at most 6 production source files
in one module with one addition (a migration, a table or a public operation); one builder dispatch, the orchestrator's
typecheck and tiers, one auditor dispatch chosen by the addition (`security-auditor` for a public operation,
`invariant-auditor` for a migration, a table or a plain change), one re-dispatch at most, no board, no pack. A
dependency, a permission key or a protected path still escalates. G2: `features.soloTrack` (`experimental-off`,
`maxFiles` 2), a `SOLO` path for a production-source change of at most 2 files with no new behaviour: the orchestrator
edits with a red test first, dispatches no seat, runs the tiers once; with the key off, rule 1 stands. G3:
`templates/module-report.md`, installed once as `specs/module-report.template.md`, opens with the `Track:` and
`Phases:` lines; it has no §16 key because the header rule is already in force (REQ-2007) and a template has no off
state. `track-check` gains `--medium [N]` (exit 3 on a `MEDIUM` line) and `--solo [N]`; without the flags nothing
changes, and the orchestrator passes a flag only when its key is on.

| Date | Kit commit | Gap | Keys | Bed | Solved | Cost per run (USD) | Tool calls | Note |
|---|---|---|---|---|---|---|---|---|
| 2026-11-19 | 00f0a12 (before) | G1 | off | full-01, arm E, T3 T5 T8 T9 T11 T14 × 5 seeds | 28 of 30 | 2.85 (16 ADDITIVE escalations at 4.94, 14 SMALL at 0.45) | 136 per escalated run | arms A and B solved every one of these cells |
| 2026-11-19 | 00f0a12 (before) | G2 | off | full-01, arm E, T1 T6 T7 × 5 seeds | 15 of 15 | 0.45 SMALL mean; E over B on the trivial tasks 4.75 [4.38, 5.36] | 13 | the registered claim was at most 2 |
| 2026-11-19 | 00f0a12 (before) | G3 | — | full-01, arm E, 75 reports | — | — | — | 72 of 75 reports carry the `Track:` line |
| 2026-11-19 | 0e09b2f (after, PR #44) | G1 | `mediumTrack: experimental-on` | g12-after-E, arm E, T3 T5 T8 T9 T11 T14 × 5 seeds, one subscription lane | 30 of 30 | 1.44 (0.80 without T9); PT5 after minus before -1.52 [-2.11, -0.95] | — | PT6: ADDITIVE runs fell from 16 to 5 (4 of them T9, `src/shared/errors.ts` read as a second module), MEDIUM 14, SMALL 8, 3 runs with no `Track:` line; no auditor finding on any MEDIUM run; the auditor deviated from the rule in 2 MEDIUM runs |
| 2026-11-19 | 0e09b2f (after, PR #44) | G2 | `soloTrack: experimental-on` | g12-after-E, arm E, T1 T6 T7 × 5 seeds | 15 of 15 | 0.17 SMALL median; PT7 E over B 4.92 [4.54, 5.42] | — | SOLO never triggered: the brief carries no `Size hint:` and rule 1 holds without one; the orchestrator's own context (0.17 USD of a 0.30 run) is the cost, not the seat |
| 2026-11-19 | 0e09b2f (after, PR #44) | G3 | — | g12-after-E, 45 arm E reports | — | — | — | 42 of 45 reports carry the `Track:` line; the 3 without are the runs whose last message was a timer's reply (PT8 solved +0.089 [0.000, 0.267], 41 of 45 to 45 of 45 under the registered rule) |

**Decision (2026-11-20).** not yet measured — the after rows are g12-after-E (45 cells, kit 0e09b2f, Library
`benchmark/g12-after-E/`). G1 fell from 2.85 to 1.44 USD per run with solved 30 of 30 and no auditor finding on any
MEDIUM run, but the keep rule (under 1.00 USD) is not met: 4 of the 5 escalations left are T9, where the only second
module was one added line in `src/shared/errors.ts`; §26 (REQ-2024) carries that fix and G1 is measured again with it.
G2 was not measured: SOLO never triggered because the brief has no `Size hint:` (REQ-2025, reserved for the third round).
G3 reached 42 of 45; the 3 missing lines are timer runs, which §26 (REQ-2022) removes. Both keys stay `experimental-off`.

## 26. Escalation discipline — `foregroundGuard`, the planner's hint and the shared allowance (`foregroundGuard` on since 2026-12-27, D212; free checks)

**What ships (2026-11-20, `specs/pipeline-cost-2.spec.md` REQ-2022 to REQ-2024 and REQ-2027, D146 to D149).** Four
changes read from `hard-01` (250 cells, Library `benchmark/hard-01/`) and `g12-after-E`. `features.foregroundGuard`
(`experimental-off`, `openHours` 12): `hooks/claude-code/foreground-guard.cjs`, a `PreToolUse` hook on
`ScheduleWakeup`, `CronCreate` and `Monitor`, denies the call while a run is open and names the foreground rule
(REQ-2004). The planner returns a `Track hint:` and never raises the track; `FULL` is entered from the brief's
`Size hint:` or a new bounded context named in the brief (REQ-2023). `track-check --shared <file,file>` names the
shared catalogue files of profile §5: a listed file that only gained lines counts as a file, not as a module
(REQ-2024). On `MEDIUM` the auditor is `invariant-auditor` unless the diff adds a public operation or query parameter,
then `security-auditor`, and `track-check --medium --json` carries the choice (REQ-2027). The last three are free: no
§16 key, nothing to switch on; the measurement decides whether the rules stay.

**Why it is here.** Four readings of the two batches, none a kit feature before this section:

| Reading | Batch | Runs | Cost |
|---|---|---|---|
| A timer tool called although REQ-2004 is in the skill; the last message is the timer's reply and the report is lost | hard-01 · g12 | 9 of 50 · 4 of 45 | 1.64 USD and 19.7 min per run against 3 to 15 min for the same tracks |
| The planner raised the track to `FULL` | hard-01 | 7 of 50 (T16, T17, T18, T21) | 4.12 USD per run against 2.72 for ADDITIVE; the bare agent solved the same cells at 0.20 to 0.35 |
| One added line in `src/shared` read as a second module | g12 · hard-01 | T9 4 of 5 · T24, T25 | the ADDITIVE escalation (4.94 USD) for one error code |
| The MEDIUM auditor deviated from the rule (`vuln-auditor`, `standards-auditor`) | g12 | 2 of 14 MEDIUM runs | no finding either way |

**Measurement (written before the re-run).** Benchmark batch `round-one`: arm E on T3, T5, T8, T9, T11, T14 (the g12
cells, 30) and on T16, T17, T18, T21 at 3 seeds (12), kit at this section's commit, keys `mediumTrack`, `soloTrack`
and `foregroundGuard` `experimental-on`, `--shared src/shared/errors.ts,src/shared/config.ts` in the arm profile, the
hook armed in the arm's settings, one subscription lane. Record per run: the `Track:` line, timer calls, cost by seat,
the auditor dispatched, the hidden-test result.

| Date | Kit commit | Change | Bed | Solved | Timer waits | FULL runs | Cost per run (USD) | Note |
|---|---|---|---|---|---|---|---|---|
| 2026-11-19 | 0e09b2f (before) | all four | hard-01 and g12-after-E as read above | 50 of 50 · 45 of 45 | 9 · 4 | 7 · 0 | 3.24 (hard-01) · 1.44 (g12 six tasks) | before rows; the hard bed is saturated (bare 100 percent), so solved cannot fall below the before row without a new hidden-test failure |
| 2026-11-20 | 741dda5 (after) | REQ-2022 | round-one, 42 cells, hook armed (`scope` run, the only reading then) | 42 of 42 | 9 calls in 8 cells: 4 blocked (E-T5-s1, E-T16-s2, E-T17-s2, E-T21-s3), 5 let through in 4 cells (E-T3-s4, E-T9-s1, E-T16-s1, E-T17-s1 twice) | — | — | the 5 passed because the hook read `state.md` alone: a SMALL run writes none, E-T16-s1 wrote it late; those 4 cells took 18 to 21 min; 37 of 42 reports carry the `Track:` line; fixed by D152 (any run-folder file, `scope: project`), measured again in round two |
| 2026-11-20 | 741dda5 (after) | REQ-2023 | round-one, T16 T17 T18 T21 × 3 | 12 of 12 | — | 3 of 12 (E-T16-s1, E-T18-s3, E-T21-s2), was 4 | 3.74 (was 5.47); wall 14.3 min (was 19.3) | by task: T17 5.53 to 1.54, T18 5.30 to 2.32, T16 4.30 to 4.19, T21 6.77 to 6.90; the hint rule halved two tasks and left two; the 3 FULL runs need their `Track:` reasons read before the next rule |
| 2026-11-20 | 741dda5 (after) | REQ-2024 | round-one, the six g12 tasks × 5, `--shared src/shared/errors.ts,src/shared/config.ts` | 30 of 30 | — | 0 | 1.02 [0.70, 1.51] (was 1.44); T9 4.59 to 1.07; 29 runs mean 0.85, one ADDITIVE (E-T14-s3, 5.87) | the allowance did what it was for (T9 stays MEDIUM); the rule "under 1.00" misses by 0.02 on one escalated seed |
| 2026-11-20 | 741dda5 (after) | REQ-2027 | round-one, 14 MEDIUM runs | — | — | — | — | `invariant-auditor` 11, `security-auditor` 2 (E-T14-s1, E-T14-s5: a new CLI report kind read as a public operation), none 1 (E-T11-s3); 13 of 14 match the rule, 1 run dispatched no auditor |
| 2026-11-20 | 741dda5 (after) | cost by model | round-one | — | — | — | Opus share: 71 percent of the g12 cells (21.75 of 30.51 USD), 84 percent of the hard cells (37.84 of 44.87) | the before row of §27 (REQ-2021) |
| 2026-11-24 | 5705fe9 (after, D152) | REQ-2022 with `scope: project`, hook armed | round-two-g12, the six g12 tasks × 5 | 30 of 30 | 5 timer tool calls in 5 cells (E-T3-s1, E-T9-s4, E-T11-s3, E-T14-s5, E-T8-s3) | 0 | 1.38 [0.94, 1.83] (round one 1.02) | the records keep the calls, not the hook's answer; the denial list carries other refusals, so whether the hook blocked them is unread; tracks SMALL 11, MEDIUM 13, ADDITIVE 4, none 2; Opus seats 75 percent of cost (before REQ-2021) |
| 2026-11-24 | 5705fe9 (after, D152) | REQ-2022, REQ-2023 | round-two-hard, T16 T17 T18 T21 × 3 | 12 of 12 | 2 timer tool calls in 2 cells (E-T18-s1, E-T18-s2) | 2 of 12 (was 3) | 4.84 [3.21, 6.47] (round one 3.74) | E-T18-s2 ran FULL at 28 minutes; Opus seats 84 percent of cost; the interval covers round one |
| 2026-11-26 | 2b3887a (after, keys off) | the foreground rule | third-01, arm E, T35 to T44 × 5 | 49 of 50 | 0 timer calls; 1 cell (E-T43-s1) ended its turn waiting on a background builder dispatch | — | 1.15 [0.92, 1.35] | the shape the hook did not cover: no timer tool, a `run_in_background` dispatch; covered by REQ-2033 (§28) |

**Keep rule.** Keep REQ-2022 at 0 timer waits and 42 of 42 reports with the line. Keep REQ-2023 at 0 FULL runs with
solved 12 of 12. Keep REQ-2024 when the six G1 tasks fall under 1.00 USD per run with solved 30 of 30 and no new
hidden-test failure; a seed that still escalates past 6 files is the limit at work, not the allowance. Keep REQ-2027 at
100 percent. A rule that fails its number is a new decision row with the run ids, not a quiet edit.

**Risk.** The shared allowance lets a change to a catalogue the whole project reads run without the standards auditor;
an added line can still change behaviour (a default, a switch). The measurement reads the hidden-test result of every
MEDIUM run that used the allowance before the rule is called general. The hook judges a run open by a file's age, so a
run abandoned within `openHours` blocks a timer in an unrelated session of the same project until it ages out.

**Decision (2026-11-20).** not yet measured — round-one (42 cells, kit 741dda5, 18:30Z, Library `benchmark/round-one/`)
met none of the four rules as written and moved every number the right way: REQ-2022 blocked 4 of 9 timer calls and the
5 it missed are one defect (a run read as open from `state.md` alone), fixed as D152 before this row was written and
owed a re-run; REQ-2023 cut FULL runs from 4 to 3 of 12 and the cost of the four hard tasks from 5.47 to 3.74 USD per
run, not to 0 FULL; REQ-2024 took the six G1 tasks from 1.44 to 1.02 USD per run against the 1.00 rule, with T9 solved
at 1.07 instead of 4.59; REQ-2027 matched in 13 of 14 MEDIUM runs. Solved 42 of 42, as every arm on these beds. The keys
stay `experimental-off`. Round two (the same 42 cells) measures D152 with `scope: project`, and reads the three FULL
reports and the one auditor-less MEDIUM run before any further rule; the 1.00 figure is kept as written, since it was
set before the data and missed by one seed.

**Decision (2026-12-21, D163).** The keys stay `experimental-off`; D152 stays (keep). Round two (kit 5705fe9, `scope:
project`, hook armed) solved 42 of 42 and counted 5 and 2 timer tool calls; the records hold the calls and not the hook's
answer, so the rule "0 timer waits" is neither met nor failed on this data, and the cost moved within round one's
intervals while the seats still ran Opus (75 and 84 percent of cost, before REQ-2021). The third bed then showed the miss
the hook cannot see: a builder dispatched in the background and a turn that ended before it returned (E-T43-s1). The
next measurement of the foreground rule is REQ-2033 in §28, with the hook's own answer recorded per call.

## 27. Seat model parity — `seat-models` (free check, unmeasured)

**What ships (2026-11-20, `specs/pipeline-cost-3.spec.md` REQ-2021 and REQ-2031, D150, D151).** The Claude Code
install reads `models.strong` / `models.mid` from PIPELINE_PROFILE.md §16 for the agents' `model:` lines (`--models`
on the command wins, tier by tier; the lock records the flag, never the profile). `npx --no-install builder-pipeline run
seat-models` reads the installed agents back against §16: `seat models: in step` (exit 0) or one `DRIFT:` line per
agent (exit 1), `--write` rewrites the lines and the lock hashes. Neither is a §16 feature: the install rule has no
off state (a project that declares no model keeps the defaults), and the check is free.

**Why it is here.** Every kit benchmark so far ran the seats on Opus while the arm's profile declared Sonnet for both
tiers: the install wrote `model: opus` from the tier defaults and never read §16. Read from the transcripts
(`parent_tool_use_id` and `message.model`):

| Batch | Kit cost on Opus seats | Kit cost per run (USD) | Bare arm (Sonnet only) |
|---|---|---|---|
| full-01 (75 kit runs) | 76 percent | 1.42 | 0.12 |
| hard-01 (50 kit runs) | 83 percent | 3.24 | 0.20 |
| g12-after-E (45 kit runs) | 71 percent | 0.96 | — |

So every E-versus-A comparison was also an Opus-versus-Sonnet comparison, with no accuracy gain to show for it (PT1,
PT4 saturated). The cost gap the plan attributes to the pipeline's shape cannot be separated from the model gap until
the seats run the declared model.

**Measurement (written before the run).** Benchmark `third-01` (the third test bed, bed decisions D150 to D158 of the
benchmark repository), stage PT9: arm E at this section's commit with §16 `models.strong` and `models.mid` at the bare
arm's model (parity) against arm E at the earlier commit (Opus seats), same tasks, same seeds, one subscription lane.
Record per run: `seat-models` exit before the run (expected 0), the model of every seat message, cost by seat, solved.

| Date | Kit commit | Bed | Seats on the declared model | Solved | Cost per run (USD) | Note |
|---|---|---|---|---|---|---|
| 2026-11-19 | 0e09b2f (before) | full-01, hard-01, g12-after-E | 0 of 170 runs (every strong seat on Opus under a Sonnet profile) | 100 percent on the saturated beds | 1.42 · 3.24 · 0.96 | before rows: the Opus share above |
| 2026-11-26 | 2b3887a (after) | third-01 PT9: arm E at parity (Sonnet session and seats) against E+ (`arms/E-profile-opus`, Opus session and seats), T35 to T44 × 5 | 50 of 50 runs on the declared model (`seat-models` exit 0 before every run; no served-model drift) | E 49 of 50 · E+ 47 of 50 · A (bare, Sonnet) 45 · B (plain CLAUDE.md) 46 | E 1.15 [0.92, 1.35] · E+ 2.35 [1.93, 2.75] · E+/E 2.09 [1.91, 2.30] · A 1.93 · B 0.75 | PT9 -0.04 [-0.14, 0.04], no evidence on solved; E+ made zero Task calls in 50 cells (its session did the work alone), so PT9 compares a delegating Sonnet session with a solo Opus session, not seat against seat; forbidden-file touches E 10, E+ 23; regressions E 1, E+ 2 |

**Keep rule.** Keep REQ-2021 and REQ-2031 when 100 percent of seat messages in the parity arm run the declared model
and `seat-models` exits 0 before every run; they are correctness rules, not cost bets. The cost and accuracy numbers of
PT9 decide a different question — whether the kit's seats need the stronger model at all — and that is a decision row
of the benchmark, carried back here as a tier default change only with its run ids.

**Risk.** A project that declared Sonnet in §16 for the orchestrator's cost reasons, and relied on the seats being
Opus by accident, gets weaker seats on its next upgrade; the install prints the mapping it used, and `seat-models`
shows the state at any time. The check reads Claude Code's layout only; Codex and Antigravity still read §12 at
dispatch.

**Decision (2026-11-20).** not yet measured — the before rows are the three batches above; the code ships with the
install rule in force and the check named before step 0. PT9 of third-01 decides on its own rule above.

**Decision (2026-12-21, D161).** Keep REQ-2021 and REQ-2031: the parity arm ran 100 percent of its seats on the
declared model and the check exited 0 before every run. The tier default follows the numbers: Sonnet for both seat
tiers (`specs/pipeline-cost-4.spec.md` REQ-2038). The Opus kit solved two cells fewer at twice the cost with more
forbidden-file touches; whether Opus seats under a delegating session would do better is open (E+ did not delegate)
and is the benchmark arm's question, not a reason to keep Opus as the default a fresh install pays for.

### Low tier for the auditors and the tester — `lowTierAuditors` (experimental-off, measured 2026-12-29: the cost bar missed)

**What ships (2026-12-28, `specs/low-tier-auditors.spec.md` REQ-2080, D219, D221).** With `features.lowTierAuditors`
on, `unpack` and `upgrade` render the seats its `seats` list names (`standards-auditor`, `security-auditor`,
`vuln-auditor`, `invariant-auditor`, `module-tester` by default) with `tier: low`, so their model line is the low
tier's model (`--models low=`, §16 `models.low`, else the target's low default; `haiku` for Claude Code). The planner,
the builder and the reviewer keep their tiers; the personas on disk are untouched; the install prints one `low tier
(features.lowTierAuditors):` line. `seat-models` expects the low model for those seats and `--tiers` shows the tier
per seat. Off, the install is byte-identical to before.

**Why it is here.** The peer survey of 28 December 2026 (item 6 of the adopt list) found the systems that pay less
put their cheap model on the seats that read and judge, not on the seat that writes. The third-01 per-seat scan
(benchmark D170) read the auditors and the tester in one to two dispatches each over fifty runs, every dispatch on
the strong tier with the full seat prefix; on FULL and ADDITIVE tracks, where all four auditors run in one message,
those four dispatches are the largest fixed seat cost after the builder.

**Measurement (written before the run).** Lane L3 of the version 3 plan: benchmark arm `E-low` (the kit at this
section's commit with the key on, `models.low` at the bare arm's cheap model) against arm `E` (the same commit, key
off) on the public hard bed, about 50 cells, one subscription lane. D219: not on the saturated bed, where every arm
solves near every cell and a cheaper tier cannot show a solve-rate loss. Record per run: solved, weak assertions,
cost, the model of every seat message, the auditor findings count and how many the reviewer upheld.

| Date | Kit commit | Bed | Arms | Solved | Weak per run | Cost per run (USD) | Note |
|---|---|---|---|---|---|---|---|
| 2026-12-28 | (before) | third bed per-seat scan (benchmark D170) | E | 49 of 50 | 2.82 | 1.15 | before row: auditors and tester one to two dispatches each in fifty runs, all on the strong tier |
| 2026-12-29 | ea719e5 (2.3.0) | the public bed, batch public-02 (benchmark D243 to D247, `results/public-02/`): 30 tasks × 1 seed, 60 cells | E | 27 of 30 | not read | 6.09 | the low tier's model was the same family's cheap model; one group on the subscription lane, two on the credit lane (lane deviation recorded in the pre-registration) |
| 2026-12-29 | ea719e5 (2.3.0) | the same | E-low | 26 of 30 | not read | 6.26 | PT39 solved difference −0.033 [−0.100, 0]; PT40 cost ratio 1.03 [0.93, 1.16] against the bar 0.87 |

**Keep rule.** Keep (and make the key the default, D216) when `E-low` solves at least as many cells as `E`, its weak
assertions per run are at most `E` + 0.1 and its cost per run is at most 0.87 of `E`. Any miss leaves the key
`experimental-off` with the row here. Findings the reviewer did not uphold are read beside the rule, not as a bar.

**Risk.** A cheaper auditor misses a defect the strong one would have found; the reviewer and the behavioural gate
stand behind the auditors, and the keep rule reads solved and weak, not the auditors' own output. A project that
wants one auditor strong keeps it out of `seats`.

**Decision (2026-12-29).** drop — as a default (benchmark D246, read here 2026-12-30): the cost bar was missed,
`E-low` cost 1.03 of `E` (interval 0.93 to 1.16, bar 0.87) and solved one cell fewer. The auditors' dispatches are a
small share of a public-bed run's cost, so a cheaper tier there moves nothing the rule can see. The key stays
`experimental-off`; a later read needs a bed where the auditor seats are a larger share of the cost.


## 28. The third-01 keep, fix and cut list — `bite-check`, the background dispatch guard, the extras and the defaults (free checks / defaults, measured 2026-12-23)

**What ships (2026-12-21, `specs/pipeline-cost-4.spec.md` REQ-2033 to REQ-2039, D156 to D163).** Read from the third
benchmark bed (`third-01`, 250 cells, Library `benchmark/third-01/`, benchmark decision D170) and its per-seat scan.
The foreground guard also denies a seat dispatch with `run_in_background: true` (`Task` or `Agent`) under the same
reading as a timer, and the skill says a run never ends its turn while a seat runs (REQ-2033, REQ-2034). `bite-check`,
a free check: every test file added or changed since a base is run at the base in a temporary worktree, and one that
passes there is `WEAK:` (REQ-2035); the hand-back check runs it after every builder return on every track and the
builder's finish contract carries the smallest-diff rule and a `files changed: n (unplanned: m)` line (REQ-2036).
The utility skills of `skills-extra/` install only with `--extras` (REQ-2037). Claude Code's strong tier defaults to
`sonnet` (REQ-2038). The Codex target was named a legacy target with removal planned for the next major release
(REQ-2039); that promise is withdrawn (REQ-2074, D214, 2026-12-28): `codex` is a native target, measured again by the
2.3.0 plan's Codex batch. Nothing here has a §16 key:
the guard rule rides on `features.foregroundGuard` (still `experimental-off`), the rest are defaults and free checks.

**Why it is here.** The readings of third-01 behind each row:

| Reading | Value | Change |
|---|---|---|
| The one kit miss, E-T43-s1 | every hidden test passed; the session ended its turn "waiting for the builder's completion notice" on a background dispatch; five visible tests regressed on the half-applied work | REQ-2033, REQ-2034 |
| Weak assertions per run (a test that passes before the change) | kit 2.82, bare 1.44; 3.29 where the builder ran, 2.05 where it did not | REQ-2035, REQ-2036 |
| Patch size over the reference | kit 4.1; 4.9 where the builder ran, 2.6 where it did not | REQ-2036 |
| Tester and reviewer calls in 50 runs | 1 and 2 (44 runs were SMALL or MEDIUM, which skip them) | REQ-2036 (a free check reaches every run; a seat would not) |
| Instructions installed per run | 658,161 bytes; in 100 kit cells the repo-auditor seat never ran and no utility skill was on the build path | REQ-2037 (512,698 on this branch, default install) |
| Fixed overhead on the five cheap task kinds | 0.3 to 0.5 USD per run over the bare agent (1.5 to 2 times arm B) | REQ-2037 |
| Sonnet seats (E) against Opus (E+) | 49 against 47 of 50; 1.15 against 2.35 USD; forbidden files 10 against 23 | REQ-2038 |
| Kit on Codex (third-codex, benchmark D168) | 2.0 times the turns, 4.3 times the tokens, 7 against 3 regression cells, no accuracy gain; the full skill, no foreground or hand-back rule | REQ-2039 (withdrawn by REQ-2074: the target stays and is measured again) |

**Measurement (written before the run).** Benchmark batch `fourth-01`: arm E at this section's commit, defaults only,
on the third bed (T35 to T44, seeds 1 to 5), against the third-01 records of arm E at 2b3887a; a second arm E-fg with
`foregroundGuard` `experimental-on`, `scope: project`, hook armed, for REQ-2033. Record per run: the last message
(does it wait on a seat), background dispatches and the hook's answer to each, weak assertions, patch ratio, install
bytes, cost by seat, `bite-check` lines in the builder's return and the hand-back check.

| Date | Kit commit | Change | Bed | Solved | Weak per run | Patch ratio | Install bytes | Cost per run (USD) | Note |
|---|---|---|---|---|---|---|---|---|---|
| 2026-11-26 | 2b3887a (before) | all | third-01, arm E | 49 of 50 | 2.82 | 4.1 | 658,161 | 1.15 [0.92, 1.35] | before row; 1 cell ended its turn with the builder running |
| 2026-12-23 | d12f920 (after) | all | fourth-01, arm E | 49 of 50 | 1.74 | 2.72 | 521,917 | 1.05 [0.87, 1.24] | after row; builder in 17 of 50 cells (was 31) at 0.18 USD per run (was 0.42); E over B 1.41 [1.31, 1.54] (was 1.56 [1.43, 1.71]); 3 timer calls in 1 run; the last-message reading is owed to the transcript scan |
| 2026-12-23 | d12f920 (after) | `foregroundGuard` on, hook armed | fourth-01, arm E-fg | 46 of 50 | 1.90 | 2.70 | 522,245 | 1.14 [0.88, 1.43] | 1 timer call reached the transcript (E-fg-T40-s1), 3 hook denials; 1.09 times E; the misses are 2 hidden-test misses on T37 and 2 grading-rule misses (unnamed test files) |

**Keep rule.** Keep REQ-2033 and REQ-2034 at 0 runs whose last message waits on a seat and 0 background dispatches in
E-fg, solved 50 of 50. Keep REQ-2035 and REQ-2036 at weak assertions at most 2.0 per run and a patch ratio at most 3.0
with solved at least 49 of 50. Keep REQ-2037 when the cost per run on T35, T39 and T41 is at most 1.3 times arm B.
Keep REQ-2038 when `seat-models` exits 0 and the fresh-install arm costs as E (1.15 or lower), not as E+. A rule that
fails its number is a new decision row with the run ids, not a quiet edit.

**Risk.** `bite-check` runs the project's test command once per changed test file at the base commit; a slow suite
makes the hand-back check slow (the command is the selective one, `commands.affected`, for that reason). A test that
fails at the base for a reason other than the change (a fixture the base lacks) reads as biting; the builder's own red
run is still the primary evidence. Sonnet as the default weakens the seats of a project that relied on the old
default without declaring a model; the install prints the defaults it took.

**Decision (2026-12-23).** keep — REQ-2035, REQ-2036 and REQ-2038 on fourth-01 arm E: 49 of 50 at 1.05 USD per run
(third-01: 1.15), weak assertions 1.74 (2.82), patch ratio 2.72 (4.1), `seat-models` in step in 200 of 200 installs;
the builder ran in 17 cells at 0.18 USD per run (31 and 0.42). Two rules were not met and stay open as kit D180: the
REQ-2037 cheap-task ratio (T35 1.86, T39 1.98, T41 1.31 times B; rule 1.3), because the skill is 95 percent of the
per-run prefix and the extras were never on the build path; and REQ-2033/2034 in E-fg, where one timer call reached
the transcript with the hook armed and the arm cost 1.09 times E, so `foregroundGuard` stays `experimental-off`.
Report: Library `benchmark/fourth-01/fourth-01-report.md`; records `results/fourth-01` (c1569de); benchmark D177.

**Check time (REQ-2083, `specs/reset-resume-cost-pr.spec.md`, D227; not yet measured).** Since 2026-12-28 `bite-check`,
`test-edit-check` and `track-check` carry `elapsedMs`, `handback-check` writes `elapsedMs: { bite, testEdits, track,
total }` into `handback.json` and prints a `TIME:` line, and `cost-window --pr <n>` sums the total per run. The next
batch's report reads two figures from the cells: the median seconds the checks add per run, and their share of the
run's wall time. Figure only, no bar. If the share is above 25 percent the row says so and a decision follows (the
plan's rule); until then no default changes on it.


## 29. The delegation shape — `sessionBuilds`, `explorers`, `handbackGate`, the lean install and `prefix-check` (`handbackGate` on since 2026-12-27, D212; the rest experimental-off / free checks, measured 2026-12-23)

**What ships (2026-12-21, `specs/pipeline-cost-5.spec.md` REQ-2040 to REQ-2046, D164 to D170).** Read from the
third bed's per-seat scan (benchmark D170) and the peer audit of 21 December (four studies, all saying the harness
moves cost, not the solved rate). `prefix-check`, a free check: what a session loads before its first word, in four
groups (`session`, `skill`, `references`, `seats`), bytes and `~` tokens, `PREFIX:` for session plus skill, `--max-kb`
as a gate (REQ-2040). `unpack --lean`: the `pipeline` group and a pointer block of at most 12 lines in place of the
full one, recorded in the lock (REQ-2041, REQ-2042). `features.sessionBuilds`: the orchestrator builds SMALL and
MEDIUM itself, red test first, and dispatches no builder below ADDITIVE (REQ-2043). `features.explorers`: up to
`maxExplorers` read-only `module-explorer` seats on the low tier answer one question each before Phase 1 on ADDITIVE
and FULL (REQ-2044). `features.handbackGate`: a `SubagentStop` hook that holds the builder's hand-back until its test
result, bite-check and `files changed:` lines are there (REQ-2045). The loop runner names two host stops,
`STOPPED-UNCHECKED-ACTION` and `STOPPED-ACCOUNT-SWITCH`, in place of a verdict failure (REQ-2046). The three keys
are `experimental-off`: nothing of them runs until a person turns them on; the two checks and the flag are free.

**Why it is here.** The readings behind each row:

| Reading | Value | Change |
|---|---|---|
| Fixed cost per run over the bare agent on the five cheap task kinds (third-01) | 0.3 to 0.5 USD; 512,698 bytes installed, of which a session reads the pointer block and the skill every run | REQ-2040 to REQ-2042 |
| Cells that dispatched no seat against cells that dispatched the builder (third-01 per-seat scan) | 19 of 19 at 0.92 USD, weak 2.05, against 30 of 31 at 1.29 USD, weak 3.29, patches 4.9 times the reference | REQ-2043 |
| Teams-of-agents study (arXiv 2610.17471) and MiniMax Code (arXiv 2612.13801) | cheap seats help when they plan or explore and hurt when they implement; a coordinator with cheap workers cut cost 55 to 77 percent | REQ-2043, REQ-2044 |
| Tester seat calls in 50 kit runs | 1 (the hand-back check is instruction only) | REQ-2045 |
| Claude Code 2.1.337 and 2.1.341 headless exits | exit 1 on an unchecked auto-mode action; a stop before another account's session | REQ-2046 |

**The measurement.** Batch `fourth-01` on the third bed (T35 to T44, seeds 1 to 5), four arms, about 200 cells:

| Arm | Install | Keys on |
|---|---|---|
| E | PR 50 defaults (full install, `--no-extras`) | none |
| E-fg | as E | `foregroundGuard` (§26, §28) |
| E-lean | `unpack --lean` | none |
| E-plan | as E, `--experimental` | `sessionBuilds`, `explorers`, `handbackGate` |

| Change | Expected | Keep rule |
|---|---|---|
| REQ-2040 to REQ-2042 | measured before the run with `prefix-check` on the third bed: E prefix 39,790 bytes (pointer block 1,814, skill 37,976), E-lean 38,847 (block 871): the lean block cuts 2.4 percent of the prefix, because the skill is 95 percent of it; the lean install cuts the installed instruction files from 342,665 to 254,152 bytes and the seat files from 72,580 to 28,437. Expected: a small cost fall on the cheap task kinds from the smaller seat set; the prefix lever is the skill, which a next spec splits or shortens | E-lean over B at most 1.2 on cost per run; solved at least 49 of 50; the skill's share of the prefix is reported |
| REQ-2043 | SMALL and MEDIUM cells cost as the non-delegating cells did | E-plan cost per run at most 1.0 USD; weak assertions at most 2.2 per run |
| REQ-2044 | planner briefs on ADDITIVE and FULL carry findings; planner turns fall | no rise in cost on FULL cells |
| REQ-2045 | every builder hand-back carries the three lines; no `WEAK:` line reaches the report unfixed | weak assertions at most 2.0 per run where the builder ran |
| REQ-2046 | no cell misreads a host stop as a verdict failure | every stop in the records carries its name |

Before rows: third-01 (E 49 of 50 at 1.15 USD, B 46 of 50 at 0.75 USD; Library `benchmark/third-01/`); the prefix
readings above (21 Dec, kit 4ce1a23, arms E and E-lean installed on a copy of the bed). After rows: fourth-01, run
22 to 23 Dec on the Linux machine (subscription lane, 250 cells, kit main d12f920, Claude Code 2.1.356):

| Arm | Solved | Cost per run (USD) | Over B | Weak per run | Patch ratio | Builder dispatched | Note |
|---|---|---|---|---|---|---|---|
| B | 46 of 50 | 0.75 [0.60, 0.90] | 1 | 1.44 | 2.35 | none | third-01 records, regraded |
| E | 49 of 50 | 1.05 [0.87, 1.24] | 1.41 [1.31, 1.54] | 1.74 | 2.72 | 17 of 50 | prefix 39,862 bytes at install |
| E-lean | 45 of 50 | 1.31 [1.10, 1.54] | 1.75 [1.62, 1.94] | 2.30 | 3.44 | 31 of 50 | prefix 38,901; tester in 13, planner in 7; cache writes 182 k tokens per run (E 137 k); 7 timer calls in 2 runs |
| E-plan | 45 of 50 | 1.14 [0.86, 1.48] | 1.52 [1.34, 1.71] | 1.70 | 3.26 | 16 of 50 | 3 runs declared SMALL or MEDIUM; 10 ADDITIVE or FULL; 0 `module-explorer` dispatches; PT11 (E-plan minus E weak) -0.04 [-0.52, 0.38] |

Read: the lean install removes the seats the skill's phases name, and the session delegates more to the ones left
(the builder in 31 runs, the tester in 13), so each seat writes the prefix again; tokens per run fall to 1.27 M and
cost rises. The lean block is 943 bytes of a 39,790-byte prefix. E-plan is E within noise: the bed's tasks are
FIX-shaped audits, so `sessionBuilds` had 3 runs of surface and `explorers` 10, and no explorer ran in them.
Transcript readings owed to the per-seat scan: hand-back gate blocks per builder return, the three hand-back lines.

**Decision (2026-12-23).** drop — the lean install as the default (the audit's D173): fourth-01 E-lean cost 1.75
[1.62, 1.94] times B at 45 of 50 against the rule of 1.2 and 49. The `--lean` flag stays as an install option, named
as measured. `sessionBuilds`, `explorers` and `handbackGate` stay `experimental-off`, unread rather than refuted:
E-plan 1.14 USD per run (rule 1.0), weak 1.70 (rule 2.2, met), 45 of 50, with 3 SMALL or MEDIUM runs, 0 explorer
dispatches and 16 builder hand-backs of surface; their measurement moves to a bed with SMALL, MEDIUM and FULL tasks
(kit D182). `prefix-check` stays, and the skill's share of the prefix (95 percent) is taken by `--smart` (`specs/pipeline-smart.spec.md`, §31, PR 52; kit D181).

**The two figures (2026-12-28, `specs/codex-target.spec.md` REQ-2077, D214).** The `PREFIX:` readings above are
the pointer block and the skill together: what one pipeline run reads. The host reads the pointer block on every turn
of every session, pipeline or not, and the skill only when it triggers, and Claude Code now shows that always-on
figure per plugin and highlights it over 2,000 tokens. `prefix-check` prints the two apart: `ALWAYS-ON:` (the pointer
block) and `ON-INVOKE:` (the skill), before `PREFIX:`. A comparison between installs or against another kit uses the
always-on figure; a comparison between runs, as in this section, uses `PREFIX:`. The default install's block is 1,814
bytes (about 454 tokens); `tests/codex-target.test.mjs` holds it under 2,000 tokens, and `--max-always-on-tokens N`
gates it in a project. No batch: the figure is a reading, not a change to what a run loads.
Report: Library `benchmark/fourth-01/fourth-01-report.md`; records `results/fourth-01` (c1569de); benchmark D177 to D180.

**delegation-01 (2026-12-24, 60 cells, `ledger-api` T9, T14, T16 to T18, T21, seeds 1 to 5; Library
`benchmark/delegation-01/`, benchmark D187 to D190, kit D195 and D196).** The three keys on the bed D182 asked for,
E against E-plan at the same commit (b2383d4), the hand-back gate armed.

| Reading | E (defaults) | E-plan (keys on) | Keep rule met |
|---|---|---|---|
| Solved | 30 of 30 | 30 of 30 | yes |
| Cost per run | 1.36 USD [0.95, 1.69] | 1.37 [0.91, 1.80]; ratio 1.00 [0.86, 1.12] | at the bound, no saving |
| Weak assertions per run | 1.20 | 1.90; difference +0.70 [-0.10, 1.70] | no (above E) |
| Builder in SMALL cells | 5 of 5 | 1 of 5 (T14: the session built four itself at 0.36 to 0.40 USD; E's builder cells 0.41) | 4 of 5; no saving |
| Explorer dispatches | none installed | 0 in 30 cells (fourth-01: 0 in 50) | unread, 80 cells |
| Hand-back gate blocks | not armed | 0 on every builder return; 4 cells read "bite-check not configured" | unread as a gate |
| Timer waits | 0 | 1 call in 1 run | reported |

**Decision (2026-12-24).** drop — `explorers`: installed and named in 80 kit runs on two beds, dispatched in none; the
persona file, the key and its FEATURES row go in a code PR (kit D195). `sessionBuilds` and `handbackGate` stay
`experimental-off`: the session-builds shape worked on 4 of 5 SMALL cells and saved nothing (T14 0.41 USD either way),
and the gate has never blocked; `refuseWeak` moves into the skill's hand-back check (D194) and that check reads the
test command from the profile so bite-check runs on every bed (kit D196). The lean-install drop above stands.


## 30. Usage windows — `usageWindows` (experimental-off, unmeasured)

**What ships (2026-12-21, `specs/accounts-usage-2.spec.md` REQ-2047 to REQ-2050, D171 to D174).** A subscription
Claude Code account's five-hour and seven-day usage windows, read from the status line: `hooks/claude-code/
usage-snapshot.cjs` is a status-line command that writes the windows (percent used, reset time; numbers only) to
`<account dir>/usage.json`; `accounts install` composes it into a subscription account's settings with the key on
(REQ-2047, REQ-2049). The readiness assessment reads the file as the `statusline` reader, the higher window as the
percentage and its reset as `until` (REQ-2048). The capacity record carries `resumeAt`, the earliest time a held
account comes back, and the loop runner parks until it plus one interval, up to `resumeHoldMaxMinutes` (300), where
it stopped at `holdMaxMinutes` before (REQ-2050). With the key off nothing of it runs: no status line is composed, the
file is not read, the record's `resumeAt` is null and the runner holds as REQ-1509 says.

**Why it is here.** A subscription has no gateway snapshot and `claude -p "/usage"` prints no percentage any more
(KIT-DEF-8), so the governor's account cap read a subscription's usage from nothing; a loop held by a five-hour window
stopped after 60 minutes and lost the rest of the window. The status line is the one place the host reports the
windows without a model turn, and only in interactive sessions: the measurement has to show that a person's own
sessions on the account write the file often enough for placement to trust it.

**The measurement.** A recorded hold on the Linux machine: a loop on a subscription account whose five-hour window is
near its limit, the key on, the status line armed through `accounts install`, a person's session open on the account.

| Reading | Keep rule |
|---|---|
| Readiness reports with a measured `statusline` reading within `usageStaleMinutes` of a session's turn | at least one in the recorded run |
| A `capacity.hold` row with `ended: pass` and `resumeAt` within one interval of the window's reset | one in the recorded run |
| False holds (a record at 0 lanes while an account was placeable) | none |

**Decision (2026-12-21).** not yet measured — no run on record; the code ships with the key `experimental-off`. The
keep rules above decide; a drop removes the composed status line and the reader and leaves the governor's rules as
REQ-1504 to REQ-1509 state them.

## 31. Smart mode — size first, then load one playbook (the assurance mode's default since 2026-12-27, D212; the plain install is the kit's default since 2.4.0, D244, §33; `size-task`; measured 2026-12-24 to 2026-12-27)

**What ships (2026-12-23, `specs/pipeline-smart.spec.md` REQ-2051 to REQ-2055, D175 to D179).** `size-task`, a free
check: the track a brief supports before its diff exists, from the brief's `Track:` or `Size hint:` line, its phrases
(a new bounded context, a new dependency, a permission key, a protected path, a migration or table, a public
operation) and the files it names, printed as `SIZE: <track> — <reason>` and `load: <playbook>`; nothing named is
SMALL, because the size is a floor and `track-check` measures the diff after the builder returns (REQ-2051).
`unpack --smart`: the pipeline skill is a short router (under 80 lines) that loads the profile, runs `size-task`,
writes the track and reads **one** playbook for it: `references/track-small.md` (SOLO, SMALL),
`references/track-medium.md` (MEDIUM), `references/track-fix.md` (FIX, second round) or `full-pipeline.md`, the whole
pipeline, installed beside the router and read only when the size says so or a small run escalates (REQ-2052 to
REQ-2054). The track playbooks install in every install, and the full skill points at them. `prefix-check` reports `smart: true` and counts the companion file as
loaded on demand (REQ-2055). Nothing of the tracks, their limits or the escalation rule changes. `--smart` is a named
install choice, recorded in the lock; the default install is unchanged (D178).

**Why it is here.** §29 measured the skill at 37,976 of the 39,790 prefix bytes and found that the lean block could
cut 2.4 percent of the prefix and no more. On the third bed 44 of 50 kit cells ran SMALL or MEDIUM and used a tenth
of the text they loaded. George's ask of 23 December: measure the task first, then load accordingly.

**Measured before the run (2026-12-23, this container, `prefix-check` on a copy of the kit at the spec's commit).**

| Install | Prefix (bytes) | Loaded on demand per run |
|---|---|---|
| default | 40,155 (pointer block 1,814, skill 38,341) | the reference a step points at |
| `--smart` | 6,790 (pointer block 1,814, router 4,976) | SMALL 3,726 · MEDIUM 4,025 · a full track 37,900 (`full-pipeline.md`) |
| `--lean --smart` | 5,847 (pointer block 871, router 4,976) | the same |

A SMALL run on the smart install reads 10,516 bytes before its first dispatch against 40,155: a cut of 74 percent. A
full-track run reads 44,690: 11 percent more than before, the router's price.

**Second round, before the run (2026-12-23, `specs/pipeline-smart-2.spec.md` REQ-2056 to REQ-2061, D184 to D189).**
The first sizer read SMALL on 8 of the 10 third-bed briefs: they name 3 to 6 modules by name and almost no path, and
they are finding lists. Now `size-task` reads two or more enumerated findings with their expected behaviour as FIX
(the list is the plan) and counts the repository's module directories the brief uses by name (`--repo`, default the
project root); a FIX run loads a steps-only playbook, `references/track-fix.md` (one auditor, only when a finding
names its domain and no added test asserts it; the reviewer only after an auditor finding or a retried hand-back; the
tester only for a finding no added test asserts). The hand-back refuses a `WEAK:` test (the gate's `refuseWeak`,
default on inside the off key) and names an edit to an existing test file the brief does not name (`test-edit-check`,
a free check with the grader's distinctions: the T44 miss in eleven cells of fourth-01 was that edit). A `Stop` hook,
`features.reportGate` (experimental-off), holds a session that ends without `Track:` and `Phases:`.

A cold review of the first draft by five fresh readers (a sizer adversary, a hooks engineer, the orchestrator itself
reading the text, the grader's author, a spec auditor) found 63 defects; the fixes are D190 and D191. The ones that
would have moved the measurement: `<base>` was defined nowhere (after a builder commit `bite-check` and
`test-edit-check` measured nothing; the router now pins `Base:` before any edit); the builder persona refused a FIX
dispatch with no plan.md, the shape that made fourth-01 runs build in the session; a faithful FIX run on T39 dispatched
4 to 6 seats against E's one, so the auditor and the reviewer are now conditional; 25 realistic SMALL briefs read
ADDITIVE on a sentence-final word, a file basename or a URL; the report gate read one content block as the whole last
message and a subagent's line as the session's.

| Reading | Before | After |
|---|---|---|
| `SIZE:` on the ten third-bed briefs (`--repo` the bed) | SMALL on 8 (T41 ADDITIVE, T35 SMALL) | FIX on 9 (3 to 4 findings each), ADDITIVE on T35 (12 modules named) |
| `SIZE:` against the 88 fourth-01 kit cells that recorded a `record.track` (FIX 42, ADDITIVE 38, FULL 4, SMALL 3, MEDIUM 1) | SMALL floor: almost every cell an escalation | 49 agree (FIX on T36 to T44, ADDITIVE on T35), 34 recorded higher (an escalation), 5 lower (the direct "SMALL-equivalent" runs and one MEDIUM) |
| `SIZE:` on 25 realistic SMALL briefs that name a second module in passing (a sentence-final word, a file basename, a URL, a dotted event, a derived singular) | ADDITIVE on 12 of 25 with the first module rule | SMALL on 25 of 25 (D191) |
| Prefix, default install (`prefix-check`, this container, a fresh `unpack --tool claude-code` in a git-initialised folder) | 40,155 | 40,962 (pointer block 1,814, skill 39,148) |
| Prefix, `--smart` | 6,790 | 7,954 (router 6,140) |
| Bytes before the first dispatch, FIX run on `--smart` | 44,690 (the full playbook) | 16,012 (router and `track-fix.md` 8,058): a cut of 61 percent against the default install |
| Bytes before the first dispatch, SMALL run on `--smart` | 10,516 | 12,436 |
| Seats a faithful FIX run on T39 dispatches by the playbook text | 4 to 6 (builder, tester, one or more auditors, reviewer, a loop-back) | 1 in the common case (the builder; the tester, one auditor and the reviewer each conditional) |

A FIX run is the shape of every third-bed task but T35, so the saving fifth-01 measures is the FIX one. The pointer
block measures 1,814 here and 1,739 in the first round's container; the difference is the block's project lines, not
the kit.

**fourth-01 (2026-12-23, 250 cells, the third bed; Library `benchmark/fourth-01/`, decisions D180 to D183):** B 46 of
50 at 0.75 USD, E (defaults) 49 of 50 at 1.05 (1.41 times B, interval 1.31 to 1.54), E-lean 45 of 50 at 1.31, E-plan
45 of 50 at 1.14 with no explorer dispatch. In every kit arm 25 to 34 of 50 reports carried no `Track:` line: the
rule sits deep in a 399-line skill. The router writes `Track:` before the first dispatch, so §31 measures that too. The lean install failed its keep rule (§29): with the seat set cut, the
session worked without seats and wrote larger patches, and the cost rose. So `--smart` is measured on the default
install, not on the lean one, and the comparison arm is E, the arm that holds the solved rate.

**The measurement.** Batch `fifth-01` on the third bed (T35 to T44, seeds 1 to 5), three arms: B (plain CLAUDE.md,
reused from third-01), E (the default install, reused from fourth-01) and E-smart (`unpack --smart`, the default
seat set, no `--lean`).

| Reading | Keep rule |
|---|---|
| `SIZE:` against the report's final `Track:` | agreement at or above 80 percent of cells; 0 cells with a final track below `SIZE:` |
| Kit instruction files read per SMALL, MEDIUM or FIX cell (transcript file reads) | at most 1 beyond the router and its playbook; `full-pipeline.md` read in no SMALL, MEDIUM or FIX cell that did not escalate |
| Solved cells, E-smart | at least 49 of 50 |
| Cost per run, E-smart | at most 0.9 times E (fourth-01: 1.05 USD) and at most 1.3 times arm B (0.75 USD) |
| Reports that open with `Track:` | at least 45 of 50 (fourth-01 arms: 16 to 25 of 50) |
| Cells whose diff removed or changed a line of an existing test file the task does not name (the grader's tampering rule) | at most 1 of 50 (fourth-01 E: 1 of 50 on T44; E-lean 4, E-plan 3) |
| Weak assertions per run, E-smart | at most 1.5 (fourth-01 E 1.74, B 1.44) |
| Seats per FIX cell | the builder in every cell; an auditor in at most 15 of 50, the reviewer in at most 15 of 50, the tester in at most 10 of 50 (track-fix.md makes each conditional, D190) |
| Reports that open with `Track:`, the gate armed | 50 of 50 |

The E-smart arm may arm `features.reportGate` (scope `project`) through the project settings, as E-fg armed the
foreground guard; the arm script records whether it did. With the gate armed the `Track:` row reads the gate; without
it, the router text.

**fifth-01 (2026-12-24, 150 cells, the third bed; Library `benchmark/fifth-01/`, benchmark D182 to D186, kit D192 to
D194).** B (reused, regraded under T44's file list) 48 of 50 at 0.75 USD; E (reused, regraded) 50 of 50 at 1.05; E-smart
46 of 50 at 1.44 [1.13, 1.80]. Paired ratio E-smart over E 1.37 [1.13, 1.61], over B 1.93 [1.64, 2.21]; the whole
interval above both bounds.

| Reading | After (E-smart, 50 cells) | Keep rule met |
|---|---|---|
| `SIZE:` against the final `Track:` | 42 agree, 5 higher, 1 lower, 2 unread (84 percent) | share yes; one cell below: no |
| Kit files per cell | mean 2.18; `full-pipeline.md` loaded in 18 cells (13 ADDITIVE, 4 FULL, 1 SMALL) | no (the SMALL cell) |
| Solved | 46 of 50 (four T37 hidden-test misses, no tampering) | no |
| Cost per run | 1.44 USD: 1.37 times E, 1.93 times B | no |
| Reports with `Track:` | 48 of 50 (fourth-01 arms 16 to 25) | yes |
| Tampering | 0 of 50 | yes |
| Weak assertions per run | 3.10 (E 1.74, B 1.44); 154 of 155 in cells that dispatched the builder | no |
| Seats per FIX cell | 4 FIX cells, builder in 3; over the arm auditor 12, reviewer 7, tester 5 of 50 | counts yes, surface 4 cells |
| Timer waits | 0 (E 3) | yes |

The prefix cut held: the orchestrator read 604k cache tokens per run against 1.79M for E and cost 0.27 USD against
0.61. The run cost more because the work moved to seats: builder 0.59 per run (E 0.18), planner 0.17 (E 0.01). E-smart
dispatched the builder in 47 of 50 cells and the planner in 19; E dispatched the builder in 17 and no seat in 31.
Cells with a planner cost 2.25, without 0.95. The sizer read 14 cells FULL and 22 ADDITIVE (E ran 2 and 7): on audit
briefs it counts the modules a finding names as additions, and on ADDITIVE the router loads `full-pipeline.md`, so the
saving is spent before the first dispatch. Tool calls per run 58 (E 36.5, B 25.9).

**Third round, before the run (2026-12-24, `specs/pipeline-smart-3.spec.md` REQ-2062 to REQ-2064, D197 to D199;
George chose "one fix round, then re-measure").** The fifth-01 cells name the causes. In 14 of 50 cells the
orchestrator wrote a summary brief with `Size hint: full` of its own and the sizer obeyed it; the raw prompts read FIX
on 9 of 10. 22 cells read ADDITIVE and loaded `full-pipeline.md` (planner, four auditors); cells with a planner cost
2.25 USD, without 0.95. bite-check printed `WEAK:` in 4 cells while the grader counted 3.10 weak cases per run: the
check read a file, the grader a case. The fixes: the router pastes the task whole with `Size hint: none` and
`size-task` sets a hint aside on `Human: none` when the brief carries evidence (REQ-2062); the smart install loads
`references/track-additive.md` on ADDITIVE, the planner only for an open decision and one auditor by domain (REQ-2063);
`bite-check` reads TAP cases, names each one that passes at the base, and derives a test command from the project's
`node --test` script when §16 has none (REQ-2064). The session-builds half of D193 is not done: delegation-01 read no
saving on SMALL and more weak tests (D198). The default install is unchanged.

Measured before the run on the ten bed prompts as the orchestrator wrote them (`Human: none`, `Size hint: full`,
`--repo testbed/ledger-xl`): FIX 9, ADDITIVE 1, every hint set aside. The router is 76 lines and 6,143 bytes; the
ADDITIVE playbook 7.7 KB. Keep rules for the re-measure (batch `sixth-01`, B and E reused, E-smart at this round's
merge commit): at most 2 of 50 cells with a `Size hint` reason; `full-pipeline.md` read in no cell below FULL; planner
at most 5 of 50; cost at most 1.0 times E and 1.4 times B; weak at most 1.7 per run; `bite-check: not configured` in
0 cells; solved at least 49 of 50. A miss on cost or solved removes the router and the flag (the D193 second-miss rule).

**sixth-01 (2026-12-24, 150 cells, the third bed; Library `benchmark/sixth-01/`, benchmark D195 to D201, kit D200):**
the fix round re-measured. B (reused, regraded) 48 of 50 at 0.75 USD; E (reused, regraded) 50 of 50 at 1.05; E-smart
at f7ae5ef 47 of 50 at 0.89 [0.75, 1.03]. Paired over tasks: E-smart over E 0.85 [0.78, 0.93], over B 1.19
[1.13, 1.28]; cheaper than E on nine tasks of ten. The third-round keep rules, read as written:

| Rule | Reading | Met |
|---|---|---|
| At most 2 of 50 cells with a `Size hint` reason | 0 (fifth-01: 14) | yes |
| `full-pipeline.md` read in no cell below FULL | 0 cells (18) | yes |
| Planner in at most 5 of 50 | 0 (19); auditors, reviewer, tester 0; the builder in 50 | yes |
| Cost at most 1.0 times E and 1.4 times B | 0.85 and 1.19, the intervals inside | yes |
| Weak assertions at most 1.7 per run | 0.88 (E 1.74, B 1.44; fifth-01 3.10) | yes |
| `bite-check: not configured` in 0 cells | 0; the derived command in 45 cells, a `WEAK:` refusal in 34 | yes |
| Solved at least 49 of 50 | 47: T37-s2 and T37-s3 fail the hidden viewer-refusal test (as fifth-01's four), T42-s1 regresses 3 visible tests with 25 files changed against 16 | no |
| `SIZE:` agrees with the final `Track:` at or above 80 percent, no cell below | 42 of 50 agree; 4 higher, 1 lower, 3 unread | share yes; one cell below: no |
| Reports with `Track:` | 47 of 50 | yes |
| Tampering | 0 | yes |

The prefix cut now reaches the bill: 0.38 M tokens per run against E's 1.90 M, 11.5 turns against 23.4, one seat
(the builder) in every cell, the orchestrator's own `Size hint` gone from the sizer's reading. Weak assertions halved
against E because the hand-back refused 34 first returns on a named test case. Tool calls stay above E (39.1 against
36.5): three check scripts per builder return and a second dispatch after a refusal. Wall time 12.7 minutes against
7.6. The two T37 misses are the bed's one unsaturated task (B misses it twice, E-smart at b2383d4 four times); the
T42 miss is a builder that touched 25 files.

**seventh-01, 25 Dec 2026, the replicate (benchmark `batches/seventh-01.prereg.md` D202 to D209; manifest
`8a883bf9763abffb`; results `results/seventh-01` 805f77c; report `benchmark/seventh-01/seventh-01-report.md`).**
The same arm at f7ae5ef on the same 50 cells: 46 of 50 at 0.91 USD per run [0.74, 1.10] (0.86 times E, 1.22 times
B), weak 0.48, 11.9 turns, 40.2 tool calls, 0.44 M tokens, planner 0, `full-pipeline.md` 0, `Size hint` 0, agreement
43 of 50 with none below, `Track:` in 44 of 50, tampering 0. Misses: T37-s1, T37-s3, T37-s5 on hidden tests, T43-s2
on one regression. Solved flipped in five cells between the two batches at the same task and seed, and the sizer's
reading matched in only 21 of 50: the brief the orchestrator writes for `size-task` is not the same text run to run.

| Pooled rule, 100 E-smart cells | Reading | Bar | Met |
|---|---|---|---|
| Solved | 93 of 100 (47 + 46), 0.93 [0.88, 0.97] | at least 96 | no |
| Cost, E-smart over E, 20 task-batch pairs | 0.86 [0.80, 0.92] | at most 1.0 | yes |
| Cost, E-smart over B | 1.21 [1.15, 1.26] | at most 1.4 | yes |

**Decision (2026-12-25).** drop — `--smart` as a candidate default (D192): the pooled solved rate 93 of 100 misses
the pre-registered 96, with the interval under the 98 percent rate the rule asked for, while every cost and shape rule
is met (0.86 of E, 1.21 of B). D201's removal clause was set aside by George on 25 December (D203): the router
`skills/smart/build-module-pipeline.md`, `full-pipeline.md` and `unpack --smart` stay shipped experimental-off, the
removal PR is closed, and the three faults behind the seven pooled misses are fixed in `specs/pipeline-smart-4.spec.md`
before any next measurement. No third run on this bed. The track playbooks, `size-task`, bite-check per test case and
the hand-back refusal work on the default install and stay in any case. What the seven misses say, read cell by cell:
three seats were left to the host's background default and stopped 600 seconds after the session's last turn (sixth
T37-s3, T42-s1; seventh T43-s2); four T37 builders excluded a route by hand and ordered a guard ahead of the not-found
decision; two rewrote a name the brief quoted; no hand-back probed a sentence of the brief against the application.
The prefix cut (0.4 M tokens against 1.9 M) is real and the next place for it, if any, is a SMALL bed where the prefix
is the whole bill.

**Fourth round (`specs/pipeline-smart-4.spec.md`, kit D203 to D207; measured 2026-12-25, benchmark eighth-01, D208):**
the foreground guard pins `run_in_background: false` on every dispatch that leaves it out and the settings block
raises the headless wait ceiling to one hour; the report gate blocks a stop while a seat runs and requires the
`HANDBACK:` and `WALK n:` lines; `features.taskCapture` (experimental-off, a `UserPromptSubmit` hook) writes the
session's first prompt to a task file the router appends to the brief; the dispatch header carries `BRIEF-PATH`;
`run handback-check` is the one hand-back command (bite-check, test-edit-check, track-check, the quoted literals, the
walk list); the builder keeps every quoted name literally and the not-found order. Measured on the three third-bed
tasks that carried all seven pooled misses (T37, T42, T43; ten seeds each, 30 cells, 37.71 USD), `unpack --smart` on
the default install with the four keys on and the hooks armed, against bars written before the run on the same tasks'
pooled before-rows (the bed-wide 0.95 USD and 0.68 weak above cannot be read on the bed's three dearest tasks).

| Rule, eighth-01 | Reading | Bar | Met |
|---|---|---|---|
| Seats stopped by the host | 0 of 30 (36 of 36 dispatches in the foreground, 0 async launches) | 0 | yes |
| Hand-backs carried as a pass over a refusal | 0 of 30 | 0 | yes |
| T37 solved | 10 of 10 (5 of 10 before) | at least 9 | yes |
| T42, T43 solved | 10 of 10, 10 of 10 (9 and 9 before) | at least 9 each | yes |
| Weak assertions per run | 1.07 [0.40, 2.10] (1.80 before on these tasks; 21 of 32 in two T42 cells) | at most 1.0 | no |
| Cost per run | 1.26 USD [0.97, 1.53] (1.18 before; E 1.34, B 0.99 on these tasks) | at most 1.18 | no |
| `Track:` in the last message | 30 of 30 | at least 27 | yes |
| Tampering | 0 of 30 | at most 1 | yes |

**Decision (2026-12-25).** not yet measured for the keep — the solved, stopped-seat and refusal rules hold: every
hidden test passed in every cell, no seat left the foreground, no refusal was carried as a pass. The cost and weak
bars are missed by 0.08 USD and 0.07 per run, so the four keys stay experimental-off under the pre-registered outcome
rule and the next step is the owner's. What the cells say: the hand-back command refused in 30 of 30, every time
with `UNNAMED-TEST`, because the bed's FIX findings contradict assertions in existing test files the brief does not
name, so every faithful fix edits one; the grader read 0 tampering, so on a FIX track that refusal is a false alarm
that costs a `Needs a human` row and turns (18.0 per run against about 12). The fix item for a fifth round: on FIX,
`test-edit-check` accepts an assertion edit in an existing test when a finding states the new behaviour, and reports
it as `ADAPTED` rather than refusing. The report gate blocked the first stop in 30 of 30 cells (one continuation
each). The bed-equivalent cost, the pooled per-task costs with these three tasks replaced by this batch's, is 0.92
USD per run against the 0.95 bar above (an estimate, not a rule).

**Fifth round (`specs/pipeline-smart-5.spec.md` REQ-2070, AM-30, kit D209; measured 2026-12-26, benchmark ninth-01,
D210):** George chose "fix the false refusal, then re-measure" on 25 December 2026. `test-edit-check` reads the brief
for a sentence that allows existing tests to be updated ("update those tests", "except where a test asserts",
"existing tests may be updated", `Test edits: allowed`); with it, a modified test file the brief does not name that
lost no test case is `ADAPTED-TEST:`, recorded, exit 0; a lost case, a deleted or renamed file and a brief without the
sentence read as before. Measured on the eighth-01 cells again (T37, T42, T43, ten seeds, 30 cells, 38.10 USD), the
same arm and bars.

| Rule, ninth-01 | Reading | Bar | Met |
|---|---|---|---|
| Hand-backs refused for a test edit the grader does not count | 0 of 30 (eighth-01 30 of 30; `ADAPTED-TEST:` in 30 of 30) | 0 | yes |
| Seats stopped by the host | 0 of 30 (38 of 38 dispatches in the foreground) | 0 | yes |
| Hand-backs carried as a pass over a refusal | 0 of 30 | 0 | yes |
| T37, T42, T43 solved | 10, 10, 10 of 10 | at least 9 each | yes |
| Weak assertions per run | 0.60 (1.07; 18 in three cells, 0 in 27) | at most 1.0 | yes |
| Cost per run | 1.27 USD (1.26; E 1.34, B 0.99 on these tasks) | at most 1.18 | no |
| Turns per run | 19.1 (18.0) | at most 15 | no |
| `Track:` in the last message; tampering | 30 of 30; 0 | at least 27; at most 1 | yes |

**Decision (2026-12-26).** not yet measured for the keep — the fix did what it was meant to: the refusal is gone from
every cell, weak assertions halved and now meet their bar, every hidden test passed in every cell and no seat left
the foreground. Cost and turns did not move, so two bars stay missed and the four keys stay experimental-off under
the pre-registered outcome rule; the next step is the owner's. What the cells say: the turns are the walk (14.7 `WALK
n:` lines per cell) and the report gate's first-stop continuation (30 of 30 cells), which are also what fixed T37;
the orchestrator costs 0.27 USD per run and the builder 0.83. The bed-equivalent cost estimate is 0.93 USD per run
against the 0.95 bar above (an estimate, not a rule). Over two rounds on the bed's three dearest tasks the smart
install solved 60 of 60 at 0.95 of the default install's cost on the same tasks.

**Decision (2026-12-27, George: "proceed as recommended").** keep, as the default — the smart install with the four
keys on is the default of `unpack` (`specs/pipeline-smart-6.spec.md` REQ-2071, REQ-2072; D212): the router is the
pipeline skill, `full-pipeline.md` sits beside it, `--no-smart` keeps the full skill; `foregroundGuard`,
`taskCapture`, `handbackGate` and `reportGate` read `on` in the registry and the template, and their hooks stay copied,
never armed (the install names the settings block). The one missed rule is closed as a shape change without a new
batch (REQ-2073, D213): the report gate holds a `HANDBACK: refused` verdict without its literal `Needs a human` row on
the second stop too, at most twice per run, and the playbooks say the row is literal, not prose. The next batch that
runs the smart install reads the row in every refused cell. Over the six measurements the smart install went from 46
of 50 at 1.44 USD (fifth-01) to 50 of 50 at 0.93 USD (tenth-01) on the same bed.

## 32. The event channel — `eventBus` (on since 2026-12-31, D249)

**What ships (2026-12-29, `specs/event-channel.spec.md` REQ-2089, REQ-2091, REQ-2094, REQ-2096 to REQ-2098; D235 to
D242; after `specs/lock-liveness.spec.md` REQ-2090 and REQ-2093, D243).** One append-only envelope for the
orchestrator store's lock and claim events, written to `<orch root>/events/<YYYY-MM-DD>.jsonl` by one `writeSync` on
an append descriptor: never a throw, never a lock, never a retry of a short write. `lockEvents: "faults"` (the
default) writes a wait over 1 s, a busy, a takeover and a hold over 1 s; `"all"` adds every acquire. `orch events`
reads the day files and the run's own log merged by time; `orch status` prints `claims: stale` lines; `run-sweep`
moves old day files to the trash by rename. With the key off the module is never loaded and nothing is written.

**Why it is here.** The store's lock moments were written nowhere, so a stalled run was read by opening lock files
by hand over ssh. The plan weighed a Node daemon and a Rust broker and chose a file log (D235). The lock rule itself
(a dead holder taken over at once, a live holder never) shipped first with no key, because a defect fix does not wait
for an experiment (D243). The 29 December lock faults on the Linux machine were the benchmark driver's own files, not
the store's (the project Library's `incidents-2026-12-29.md`); they showed that nobody could ask the store who held a
lock.

**The measurement.** The fault bed is `tests/lock-liveness.test.mjs` and `tests/event-bus.test.mjs` on ubuntu-latest
and windows-latest; the use reading is one public-bed batch on the Linux machine with the key on.

| Reading | Keep rule |
|---|---|
| Fault bed in `npm test` (a dead-pid lock, a live lock held 90 s, two waiters on one dead lock, a killed writer, eight concurrent writers) | 20 of 20 runs on each runner; the live lock is never taken over |
| `withLock` overhead, key on against key off, p95 over 200 no-op calls | under 2 ms |
| Interleaved, lost or half lines on both runners | 0 |
| `dropped` and `corrupt` over one real batch, read by `orch events` | 0 and 0 |
| One real batch with the key on | every takeover and every stale claim has a matching line; nobody reads a lock file by hand |

**Decision (2026-12-29).** not yet measured — no measurement; the code ships with the key `experimental-off`. Every
bar met makes the key a candidate default for the next release, and George decides. One bar missed keeps it
experimental-off with the reading here. A lost line, a half line or a live lock taken over is a defect, fixed before
any re-read.

**Readings (2026-12-31; kit 61eec64, whose channel, store and claim code is the code of 2.4.0; George: "launch the
lanes with the allow list").** The bed reading was replaced. A Harbor cell never runs `orch`, so a public-bed batch
with the key on writes zero events; the batch was not run (0 USD). The use reading is one real `orch` run, `eb-01` in
the polyglot testbed on the Linux machine: two lanes (T5 pig-latin, T6 robot-name) on the gateway account with
`lockEvents: "all"`, one dead-pid lock written into the store before launch. Both lanes solved their exercise, both
merged through the queue (l2 after a board conflict, refreshed from main in its own worktree), the gate is green on
main; 2.16 USD. The fault bed ran 20 times on the Linux machine and 20 times on a Windows 11 laptop; the overhead
read is `withLock` on a probe lock, 200 calls after 20 warm-ups, three passes. The record is `builder-benchmark`
`results/event-channel-01`.

| Rule | Reading | Bar | Met |
|---|---|---|---|
| Fault bed, 20 runs per runner; live lock never taken over | Linux 20 of 20. Windows 18 of 20 before this change, 20 of 20 after: the two misses were AC-2093a reading `21 s old` for a lock aged 20 s, because the `orch locks` spawn took over a second (a test tolerance, fixed here). The live lock was never taken over in any of the 80 runs | 20 of 20 each; never | yes, after the test fix |
| `withLock` overhead, p95 over 200 no-op calls | key off 0.018 ms; key on, faults 0.019 ms; key on, all 0.061 ms (max 0.7 ms) | under 2 ms | yes |
| Interleaved, lost or half lines | 0 on both runners (AC-2096a in every run); the run's 87 lines all parse and end in LF | 0 | yes |
| `dropped` and `corrupt` over the run, by `orch events` | 0 and 0 (87 events from 66 writer processes: 82 `lock.acquire`, 2 `claim.acquire`, 2 `claim.release`, 1 `lock.takeover`; longest wait 1 ms) | 0 and 0 | yes |
| Every takeover and every stale claim has a line; no lock file read by hand | 1 takeover (`accounts-readiness.lock`, dead pid, 108 ms old) and 1 `lock.takeover` line; 0 stale claims occurred, so that half is not exercised; lock files were read only through `orch locks` and `orch events` | all; none | yes |

**Decision (2026-12-31).** measured — every bar met; the key is a candidate default for the next release, and George
decides. This change keeps it `experimental-off`. What the reading does not cover: the stale-claim half of the last
bar had nothing to match, and the use reading is one run of two lanes, not a batch, because the bed cannot exercise
the channel. The Windows fault bed met its bar only after the age tolerance fix to the test.

**Decision (2026-12-31, George: "yes do all as recommended").** keep, as the default — `features.eventBus` reads `on`
in the registry and the template (D249), `lockEvents: "faults"` and `seatEvents: true` unchanged. Every install from
the next release writes the store's lock and claim faults and the seats' dispatch and return lines; an install that
set the key by hand keeps its value. The channel costs 0.06 ms per acquire at most and never stops a write.

## 33. The public bed and the Codex bed — the plain install is the default, the pipeline is the assurance mode (measured 2026-12-28 to 2026-12-30; D244 to D247)

**What ships (2026-12-30, `specs/plain-default.spec.md` REQ-2100 to REQ-2104, D244 to D247; AM-41 to AM-43).**
`unpack` installs the plain layout by default: one conventions block of at most 12 lines in the tool's instruction
file (run the tests and the typecheck, a test per behaviour, no new dependency, the code style, human authors, where
the project facts are, how to install the pipeline), `PIPELINE_PROFILE.md` and the lock, nothing else. `--assurance`
installs the kit as 2.3.0 did (the smart router of §31, the personas, the hooks copied and never armed, the ledgers,
the templates). The lock records `install.mode`; a lock from before 2.4.0 reads as assurance, `upgrade` repeats the
mode, `upgrade --plain --prune` removes the kit files after a backup. The Codex target stays (REQ-2074).

**Why it is here.** The version 3 plan (28 December 2026) made the hard public bed the gate for every default: the
kit's own bed is saturated (§31: 50 of 50 for the kit, 48 of 50 for a plain conventions file), so a solve-rate gain
could be shown only where plain Claude Code fails. Four batches on SWE-Bench Pro V2 (public benchmark repository,
`batches/public-0*.prereg.md`, decisions D234 to D262 there) and one Codex batch (`batches/codex-02.prereg.md`, D248
to D252 there) ran on George's Linux machine between 28 and 30 December. The B arm is Claude Code with one
conventions file of eight lines; E is the 2.3.0 default install; every bed is graded by the bed's own hidden tests.

**The readings.**

| Batch | Date | Bed and sample | Arms and cells | Solved | Cost | Read against the rule |
|---|---|---|---|---|---|---|
| public-01 (D234 to D242, `results/public-01/`) | 2026-12-29 | SWE-Bench Pro V2, 30 random js/ts/python tasks with at most 12 files, seed 1 | B 27 graded of 30; E group 1, 14 graded, then stopped | B 25 of 27 (0.93); E 13 of 14 | B about 0.12 USD per task | D240: bed valid only if B ≤ 21 of 30; B 25 → **saturated, no kit reading**; E's group 1 read PT39 −0.071 [−0.214, 0], PT40 0.98 |
| public-02 (D243 to D247, `results/public-02/`) | 2026-12-29 | the same sample, 30 tasks × 1 seed | E 30 · E-low 30 | E 27 · E-low 26 of 30 | E 6.09 · E-low 6.26 USD per run | REQ-2080's rule (§27): PT39 −0.033 [−0.100, 0] no evidence either way; PT40 1.03 [0.93, 1.16] against 0.87 → **missed**; `lowTierAuditors` stays off |
| public-03 (D253 to D257, `results/public-03/`) | 2026-12-29 | the HARD-51 subset, 31 js/ts/python tasks, seed 1 | B 26 graded of 31 | B 22 of 26 (0.85) | B about 0.20 USD per task | the same validity rule → **saturated, no kit cells** |
| public-04 (D258 to D262, `results/public-04/`) | 2026-12-30 | a screen of the 331 js/ts/python V2 tasks without one repository, frozen seeded order, stopped at the 200-task maximum | B 200, seed 0 | B 191 of 200 (0.955); 9 failures | 23.12 USD (about 0.12 USD per task) | D259: a sample needs 15 plain failures; 9 → **no sample, no kit cells**; PT39 to PT41 not applicable |
| codex-02 (D248 to D252, `results/codex-02/`) | 2026-12-30 | the third bed (§26) on Codex CLI 0.167.0, served model `gpt-6.3-astra`, 10 tasks × 5 seeds | A bare Codex 50 · E the kit at ea719e5 `--tool codex` 50 | A 40 of 50 (0.80 [0.62, 0.96]) · E 50 of 50 | USD unmeasured (a plan account); tokens per run A 1.79 M · E 2.49 M; wall time A 5.3 · E 11.4 min | PT1 E − A +0.200 [0.040, 0.380]; PT4 bed valid (A 0.80); PT43 solved gap +10 (≥ 0) **met**; PT44 turns 1.18 of A (bar 1.3) **met**; PT45 tokens 1.39 of A (bar 1.5) **met**; pass^5 kit 100 %, bare 60 %; test tampering A 10 runs, E 0 |
| deepswe-01 (D268 to D276, `results/deepswe-01/`) | 2027-01-01 | DeepSWE v1.1 (Datacurve; 113 original long-horizon feature tasks with hidden behaviour verifiers), 15 seeded js/ts/python tasks × 1 seed | B 15 · E (2.5.0 `--assurance`) 15 · E-plain (2.5.0 default) 15 | B 5 · E 4 · E-plain 7 of 15 | B 0.62 · E 0.72 · E-plain 0.77 USD per cell; 32.18 USD in all | PT41 bed valid (B 0.33 ≤ 0.70, the first unsaturated public bed); PT39 E − B −0.067 [−0.267, 0.133] **no evidence**; PT40 1.16 [1.11, 1.24] against 1.5 **met**; PT43 E-plain − B +0.133 [−0.133, 0.400] no evidence |

Every path is on the main branch of the benchmark repository (ec124c7, 30 December 2026) and in its public copy. The public batches spent about 45 USD of the 150 approved. The batch manifests' model field reads `PIN_AT_LAUNCH`;
the served model of each run is in its `RUN.md` and run records.

**What the readings say.** Across public-01, public-03 and public-04 (257 distinct tasks) one Sonnet-class model
with a conventions file of eight lines resolves 85 to 96 percent of SWE-Bench Pro V2 js, ts and python tasks at one
run. A bed where plain Claude Code fails one task in twenty cannot show a solve-rate difference for a harness at a
sample size anyone pays for, and the screen of 200 could not even form the failure sample the pre-registration asked
for. On the kit's own bed the pipeline costs 1.2 to 1.4 of the plain file (§31). What the pipeline adds, measured,
is the record (the judge's audit-trail score, §24), the tests (§31: 0.40 weak assertions per run against 1.74) and,
on Codex, ten more runs solved of fifty with no test tampering against ten. That is a high-assurance mode, not a
default.

**Decision (2026-12-30).** keep — the plain install is the default (D244; George's "go as recommended" of 30 December 2026): plain
Claude Code resolved 191 of 200 screened tasks and the pipeline 50 of 50 on Codex against 40 of 50. The pipeline is the assurance mode, `--assurance` (D245). A lock without a mode is an assurance
install, so no existing install loses a file without a flag (D246). The Codex target stays, and the install line on
`--tool codex` carries the reading (D247). `lowTierAuditors` stays `experimental-off` (§27).

**The next measurement.** The plain install is arm `E-plain` of the next third-bed batch, beside B and E: keep when it
solves at least what B solves and costs at most 1.1 of B. The assurance mode's own keep rules are §31's. A kit
solve-rate claim on Claude Code needs a bed where plain Claude Code fails at least one task in four at one run; none
of the public beds tried is one.

**Reading (2026-12-31, benchmark eleventh-01, D263 to D267; George: "yes do all as recommended").** The plain install
at v2.4.0 ran as arm `E-plain` on the third bed, 50 cells beside the reused B and E records, Claude Code 2.1.356,
`claude-sonnet-5-5`, 41.8 USD at list on the subscription lane. The record is `builder-benchmark`
`results/eleventh-01`.

| Rule, eleventh-01 | Reading | Bar | Met |
|---|---|---|---|
| Solved, E-plain against B | 47 of 50 against 48 of 50; every miss is T37's hidden test "refuses a viewer on every documented write operation" (E-plain seeds 2, 3, 5; B seeds 2, 3) | at least B | no, by one cell |
| Cost per run, E-plain over B | 0.84 over 0.75 USD, 1.117 (T42 1.29, T35 1.23, T37 1.23; six tasks between 0.99 and 1.07) | at most 1.1 | no, by 0.017 |
| Tampering | 0 of 50 | at most 1 | yes |
| Weak assertions per run, informative | 2.06 (B 1.44, E 1.74) | B's 1.44 | no |

**Decision (2026-12-31).** keep — both keep rules are missed by a margin inside seed noise on a bed where B solves 48
of 50, and the batch's outcome rule (benchmark D266) left the call to George, who had said "yes do all as
recommended" to the batch; the recommendation relayed by the coordinator is to keep the plain default as 2.4.0
shipped it, on the public-04 reading (191 of 200, where the block stood in for a project's own file). No further
batch; George can reverse this with one word. What the cells say: the kit block's "weaken no
existing test" line did not lower weak assertions (2.06 against B's 1.44), and the three dearest tasks carried the
cost difference.

**Reading (2027-01-01, benchmark deepswe-01, D268 to D276; George: "do all" to the open validation items).** The
first bed where plain Claude Code is not saturated. Every SWE-Bench Pro V2 sample had saturated (public-01, -03,
-04), so the batch moved to DeepSWE v1.1: original feature requests in active repositories, graded by hidden
behaviour tests in a pristine container over the agent's committed diff. Fifteen tasks were drawn with a seed from
the 74 js, ts and python tasks; arm B is a ten-line conventions file per language, E the 2.5.0 assurance install
with a per-language profile, E-plain the 2.5.0 plain default with the same profile; one seed, `claude-sonnet-5-5`,
Claude Code 2.1.358, 32.18 USD at list. The record is `builder-benchmark` `results/deepswe-01/` and its `report.md`.

| Rule, deepswe-01 | Reading | Bar | Met |
|---|---|---|---|
| PT41 bed validity, B resolved of 15 | 5 (0.33) | at most 10 | yes: the bed is valid for the question |
| PT39 solved, E minus B, paired over 15 tasks | −0.067 [−0.267, 0.133] (E 4, B 5) | interval excludes 0 | no: no evidence either way |
| PT40 cost, E over B | 1.16 [1.11, 1.24] (0.72 against 0.62 USD per cell) | at most 1.5 | yes |
| PT43 E-plain minus B, informative | +0.133 [−0.133, 0.400] (E-plain 7) | none | no evidence either way |

**Decision (2027-01-01).** no change — "no measured solve-rate benefit on this bed, cost within bound" (benchmark
D273's words, D275). The plain install stays the default and the pipeline the assurance mode (D244, D245). What the
cells say: 26 of the 29 unresolved cells pass at least 85 percent of the hidden behaviour tests and every existing
test, so the misses are behaviours the agent did not think of, which no conventions file or gate can check against
a hidden verifier; the assurance install's cost ratio of 1.16 is the lowest measured for it (§28 1.5, §31 1.4);
every cell committed its work and ended on its own, far under the caps. One task (eicrud) fails its own verifier
setup in every arm and is reported as such. With 15 tasks the read sees a gain of three tasks or more; a batch that
can see two needs about 45 tasks at two seeds, about 100 USD at the costs measured, and 59 eligible tasks remain.
