# Spec — low-tier-auditors: the auditors and the tester on the low model tier

Module: low-tier-auditors
Status: drafted under the autonomy mandate of 16 November 2026; George lifted the hold on the 2.3.0 code lanes on
28 December 2026 ("take my standing OK and proceed")

> Lane C6 of the version 3 plan (https://claude.ai/artifact/WsHEkm98o7a98AnoEvm6Wt, REQ-2080, D219). Code only: the
> key ships `experimental-off`; the measurement runs later on the public hard bed. Maintainer-only; it does not ship.

## Intent

Every kit seat except the explorer runs on the strong or the mid tier, and both tiers default to the same model
(REQ-2038). The peer survey of 28 December 2026 found the seats that read and judge are where other systems spend
their cheap model, and the third bed showed the four auditors and the tester are dispatched in a small share of runs
yet carry a full strong-tier prefix each time they are. One key moves those five seats to the `low` tier at install:
the planner, the builder and the reviewer keep their tiers, because they write the code and hold the last word on it.

The kit already has a `low` tier (`tier: low` on the explorer persona; `--models low=`, `models.low` in §16, the
adapter default `haiku` for Claude Code). Nothing new is invented: the key rewrites the five personas' `tier:` line
before the adapter renders them, so every native target (Claude Code, Codex, Antigravity) and every other target that
reads the tier from the installed text sees the same choice. `seat-models` reads the same list, so an install with the
key on is `in step`, and `--tiers` shows the tier every installed seat runs on.

## Scope

- In: the key `features.lowTierAuditors` (state, `seats`) in the registry and the template · the install-time tier
  rewrite in `cli.js` (`unpack`, `upgrade`) with one printed line · `seat-models` reading the key and `--tiers` ·
  the template §12 sentence · FEATURES, USAGE, the Claude Code adapter page · EXPERIMENTS §27 (the before row and
  the measurement plan) · DECISIONS D219, D221 · CHANGELOG.
- Out: any change to the personas' own `tier:` lines (they stay neutral) · the measurement batch (lane L3) · a
  default change (needs the §27 row) · the dispatch rules of the pipeline skill (which seat runs stays as it is) ·
  the orchestrator's own model.

### INVARIANTS

- Zero dependencies and Node 18. CommonJS logic in `scripts/lib/`.
- With the key off, or absent, every installed agent is byte-identical to the install before this change.
- The personas under `agents/` keep their `tier:` lines; the rewrite happens in memory at install only.
- The rewrite changes the `tier:` line alone; name, description, capabilities, effort and the body are untouched.
- `seat-models` with the key on and `models.low` declared is `in step` after an install with the key on.
- No bed name ships in kit text (`genericity`).

## Actors

| Actor | Source |
|---|---|
| the profile registry | scripts/lib/profile.cjs, PIPELINE_PROFILE.template.md |
| the installer | cli.js (`unpack`, `upgrade`) |
| the seat-models check | scripts/seat-models.mjs, scripts/lib/seat-models.cjs |

## Requirements

| Id | Requirement | Actor | Kind | Source |
|---|---|---|---|---|
| REQ-2080 | `features.lowTierAuditors` (`experimental-off`; `seats` defaults to `standards-auditor`, `security-auditor`, `vuln-auditor`, `invariant-auditor`, `module-tester`). While the key is active in the project's profile, `unpack` and `upgrade` render every persona whose `name:` is in `seats` with `tier: low` in place of its own tier, for every target, and print one line `low tier (features.lowTierAuditors): <seats> (<the low model per native target>)`. The `tier:` line is the only change; the personas on disk are untouched. Off or absent, the install is byte-identical to before. `seat-models` reads the same list: the expected model of a seat in `seats` is the declared `low` model while the key is active; `--tiers` prints one `tier: <seat> <tier>[ (features.lowTierAuditors)]` line per installed kit agent; the JSON carries `lowTier`. | the profile registry, the installer, the seat-models check | behaviour | survey item 6; third-01 per-seat reading (auditors and tester dispatched in a small share of runs, strong-tier prefix each time) |

## Acceptance criteria

| Id | Req | Verb | Given | When | Then |
|---|---|---|---|---|---|
| AC-2080a | REQ-2080 | assert | the registry and the template | read | `FEATURES.lowTierAuditors` has `state: 'experimental-off'` and the five `seats`, `experiment: '§27'`; the template §16 block carries the same line; `models.low` is in the registry defaults |
| AC-2080b | REQ-2080 | assert | a project whose profile sets the key `on` | `unpack --tool claude-code` | the five agents carry `model: haiku`; `module-planner`, `module-builder`, `module-reviewer` carry `model: sonnet`; stdout has the `low tier (features.lowTierAuditors):` line naming the five and `low=haiku`; `builder/agents/*.md` still read `tier: strong` or `tier: mid` |
| AC-2080c | REQ-2080 | assert | a project without the key, and one with the key `off` | `unpack --tool claude-code` | every agent file is byte-identical to the adapter's render of the persona with the default models; no `low tier` line |
| AC-2080d | REQ-2080 | assert | a project whose profile sets the key `on` with `seats: ["vuln-auditor"]` and `models.low: "claude-haiku-5-5"` | `unpack --tool claude-code --models strong=claude-sonnet-5-5` | `vuln-auditor.md` carries `model: claude-haiku-5-5`; `standards-auditor.md` carries `model: claude-sonnet-5-5`; `seat-models` exits 0 with `in step`; `--tiers` lists `tier: vuln-auditor low (features.lowTierAuditors)` and `tier: standards-auditor strong` |
| AC-2080e | REQ-2080 | assert | a project whose profile sets the key `on` | `unpack --tool codex --models codex.low=gpt-5-mini` | the five agent TOML files carry `model = "gpt-5-mini"`; `module-builder.toml` carries no `model` line |
| AC-2080f | REQ-2080 | assert | an install with the key `on`, then the key set `off` in the profile with `models.strong` declared | `seat-models` | exit 1, one `DRIFT:` line per rewritten seat naming the strong model; `--write` puts them back |
| AC-2080g | REQ-2080 | assert | FEATURES.md, USAGE.md, adapters/claude-code.md, PIPELINE_PROFILE.template.md §12, EXPERIMENTS.md §27 | read | each names `lowTierAuditors`; §27 carries the before row and the keep rule of the plan |

## Expected effect and measurement

Lane L3 of the plan: benchmark arm `E-low` (the kit with the key on) against arm `E` on the public hard bed, about
50 cells (D219: not on the saturated bed, where no arm can show a solve-rate loss). Keep rule: solved ≥ E, weak ≤
E + 0.1 per run, cost ≤ 0.87 E. A kept rule makes the key the default (a §27 row and D216); a missed rule leaves it
`experimental-off` with the row.

| Change | Expected | Pass line |
|---|---|---|
| REQ-2080 | auditor and tester spend falls to the low tier's price with no solve-rate loss | the keep rule above, read on the E-low batch |

## API contract

No API contract. `seat-models --json` gains `lowTier` (the seats the key moves, `[]` when off) and `lowTier: true`
on each moved entry.

## Oracle amendments

| Oracle | Entry | Why | Decision |
|---|---|---|---|
| ORACLE.md | none | no decision rule an oracle must apply | dropped |

## Amendments to earlier specs

| Id | Clause | Change | Decision |
|---|---|---|---|
| none | pipeline-cost-3 REQ-2021, REQ-2031 keep their text: the install reads §16 and the check reads it back; the tier a seat is read at is the persona's, or `low` under this key | — | D221 |

## Open questions

| Id | Question | Blocks | Answer |
|---|---|---|---|
| Q-1 | Why rewrite the tier at install rather than add a per-seat model map to the profile? | REQ-2080 | A tier is what every adapter already reads, so one rewrite reaches Claude Code, Codex, Antigravity and the prompt-file targets alike; a model map would need one entry per target and would bypass `--models` and §16. Answered 28 December 2026 (D221). |
| Q-2 | Why not change the personas' own `tier:` lines? | REQ-2080 | The personas are the neutral source; the key is a measured choice that must be reversible by one profile edit and `upgrade`, with the files on disk unchanged. Answered 28 December 2026. |
| Q-3 | Why is the reviewer not in the list? | REQ-2080 | The reviewer holds the last word on the diff and the survey's cheap-model evidence covers readers that cite, not the seat that passes or fails a module. The list is a setting (`seats`), so a project can add it. Answered 28 December 2026. |
