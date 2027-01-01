# 🏗️ Builder — a build pipeline for AI coding agents

<p align="center">
  <img alt="agent-agnostic" src="https://img.shields.io/badge/agents-agnostic_by_design-critical?style=flat-square">
  <img alt="pipeline" src="https://img.shields.io/badge/pipeline-13_phases-blue?style=flat-square">
  <img alt="personas" src="https://img.shields.io/badge/personas-11_agents-8A2BE2?style=flat-square">
  <img alt="harnesses" src="https://img.shields.io/badge/--tool_targets-11-success?style=flat-square">
  <img alt="deps" src="https://img.shields.io/badge/CLI_dependencies-zero-brightgreen?style=flat-square">
  <img alt="node" src="https://img.shields.io/badge/node-%E2%89%A518-339933?style=flat-square&logo=node.js&logoColor=white">
  <img alt="install" src="https://img.shields.io/badge/install-npm-orange?style=flat-square">
  <img alt="inert" src="https://img.shields.io/badge/at_rest-100%25_inert-lightgrey?style=flat-square">
  <img alt="ci" src="https://github.com/geopjinfo/builder-pipeline/actions/workflows/test.yml/badge.svg?branch=main">
</p>

Builder is a kit for software projects that use an AI coding agent. It gives the agent a team of specialist roles,
one fixed build method and a set of record files. You write a short brief. The kit plans the change, writes the tests
first, builds, tests, audits and documents it, and records each step. Nothing is marked done without evidence.

It is one Node package with zero dependencies. It works with **Claude Code**, **Codex** and **Antigravity** natively.
Any other agent that reads an `AGENTS.md` file gets the same method through prompt files.

It installs in two modes. The **plain install** (the default since 2.4.0) writes one conventions block of at most 12
lines into your agent's instruction file and `PIPELINE_PROFILE.md` for the project facts, and nothing else. The
**assurance mode** (`--assurance`) installs the pipeline: the roles, the method and the records. Use it for a change
that needs a plan, tests first, an audit and a record, and on Codex, where it measured a solve-rate gain.

## 👤 Who it is for

- You use an AI agent to write code, and you want each change planned, tested, reviewed and recorded.
- You work alone or in a small team, and you want one method that every agent follows.
- You want to know what the agent did, why it did it, and what it left for later.

## ⚙️ How it works

```
  your brief
      │
      ▼
 ┌───────────┐    ┌───────────┐    ┌───────────┐    ┌───────────┐    ┌───────────┐
 │  size the │───►│   plan    │───►│   build   │───►│  test and │───►│ document  │
 │   task    │    │           │    │(tests 1st)│    │   audit   │    │ and gate  │
 └───────────┘    └───────────┘    └───────────┘    └───────────┘    └───────────┘
        one specialist agent per step · every step writes to the project ledgers
                                                                           │
                                                                           ▼
                                                        a reviewed change, and its record
```

1. You write a brief: what to build, and what "done" looks like.
2. The kit sizes the task and picks a track. A one-line fix takes the short track. A new module takes the full one.
3. A planner writes the plan. A builder writes the tests first, then the code.
4. A tester and an auditor check the change. A writer documents it.
5. A gate reviews the whole change. It stops for you where a human must decide.
6. Every step writes to the ledgers: the build board, the decision log and the deferred-work list.

## ✅ Why use it

- **Measured, and honest about it.** On a public bed (SWE-Bench Pro V2, 257 tasks, one Sonnet-class model) plain
  Claude Code with one short conventions file resolved 85 to 96 percent of tasks at one run. The pipeline could show
  no solve-rate gain there, so the plain install is the default. On the kit's own bed the pipeline solved 50 of 50
  runs at 0.93 USD per run against 48 of 50 at 0.75 USD for the plain file. On Codex it solved 50 of 50 against 40
  of 50 for bare Codex. The numbers are in [`EXPERIMENTS.md`](EXPERIMENTS.md) §31 and §33.
- **No lost work.** Each step writes to a ledger. A task is done only when the ledger shows the evidence.
- **Your project, your rules.** Setup reads your docs and writes your project facts into `PIPELINE_PROFILE.md`. The
  kit carries no rules from another project.
- **Inert until you say so.** The install adds nothing active. No agent, skill or hook registers until setup runs,
  and you confirm each choice.
- **Zero dependencies.** One Node package, Node 18 or newer. After the install the kit runs offline.

Built and used by its author on one production backend. That project's data cannot ship (the kit keeps no project
ids). Published measurements start with 2.0.0.

---

## 🚀 Getting started

### 1. Install

You need Node 18 or newer. Run this at the root of your project:

```
npm i -D builder-pipeline
npx --no-install builder-pipeline --version
```

Then install the mode you want:

```
npx --no-install builder-pipeline unpack --tool claude-code               # plain: one conventions block + PIPELINE_PROFILE.md
npx --no-install builder-pipeline unpack --tool claude-code --assurance   # the pipeline: roles, method, records
```

`upgrade --assurance` moves a plain install to the pipeline later; `upgrade --plain --prune` moves back. The lock
records the mode, so `upgrade` repeats it.

To pin a git tag in place of a registry version: `npm i -D github:geopjinfo/builder-pipeline#<tag>`. Both forms
install the same files. After the one fetch the kit runs offline.

Always type `npx --no-install builder-pipeline`. It runs the copy installed in your project, and it stops when there
is none. Without `--no-install`, the same command fetches the newest release from the registry, not your version.

### 2. Paste the setup prompt

Open your AI tool at the project root. Paste this line (from [`SETUP_PROMPT.md`](SETUP_PROMPT.md)), with `<version>`
replaced by the version you installed:

```
Set up builder in this project: run `npx builder-pipeline@<version> bootstrap`, then follow the builder-init skill.
```

`bootstrap` adds one thing: the `builder-init` skill, for each AI tool it finds. The skill does the rest, and you
confirm each decision.

| Tool | Where `bootstrap` puts the skill | Run setup again later |
|---|---|---|
| Claude Code | `.claude/skills/builder-init/SKILL.md` | `/builder-init` |
| Codex | `.agents/skills/builder-init/SKILL.md` | `$builder-init` |
| Antigravity | `.agents/skills/builder-init/SKILL.md` | ask for the `builder-init` skill by name |

Several tools in one project: `bootstrap` adds the skill for each. Run `builder-init` from any one of them; the
choices file is shared. Any other agent: `npx --no-install builder-pipeline unpack --tool <target>` (see
`npx --no-install builder-pipeline targets`), then open [`DISCOVERY.md`](DISCOVERY.md) in it.

### 3. New project or existing project

`builder-init` decides from what is in the repository (`npx --no-install builder-pipeline inventory` prints the
evidence):

- **Greenfield**, an empty or near-empty repository. The skill asks you what you build, for whom, with which stack
  and in which domain. It drafts `PIPELINE_PROFILE.md` from your answers.
- **Brownfield**, a repository with code, docs and an agent setup. The skill reads them. It lists every skill, agent,
  persona and hook you already have, and scores each against the kit. It shows one table, keep yours / use the kit's /
  keep both (the kit's renamed `builder-<name>`), with reasons, before it installs anything.

Then it asks which mode you want (plain, the default, or `--assurance` for the pipeline), installs
(`npx --no-install builder-pipeline unpack [--assurance]`), fills the profile from your docs, verifies
(`npx --no-install builder-pipeline verify`) and runs the persona detector (`persona-detect`). The detector proposes
personas for your project and makes none an agent until you confirm it.

### 4. What setup will and will not touch

| Will | Will not |
|---|---|
| write one conventions block and `PIPELINE_PROFILE.md` (plain), or with `--assurance` add the kit's personas, skills and pointer block for the tools you chose | overwrite, rename or delete any of **your** skills, agents, personas or hooks. **Your items win**: a clash nobody decided is skipped and reported, never installed |
| record each keep / kit / both answer in **`builder.choices.json`** (commit it), so a later `upgrade` never undoes it | arm a hook. Hooks are copied, never armed; enabling one is your act |
| record what it wrote, file by file, in **`builder.lock.json`** (commit it) | touch the text around its pointer block in `CLAUDE.md` / `AGENTS.md`. Only the marked block is the kit's |
| seed the project-owned files once: `PIPELINE_PROFILE.md`, the boards, the deferred registry, the decision log, the brief templates | rewrite a project-owned file once it exists, not on `unpack`, not on `upgrade` |
| append `.pipeline/` to `.gitignore` | copy the kit's scripts into the project. Installed as a package they run from it: `npx --no-install builder-pipeline run <name>` |

**Local edits are kept.** A kit-owned file you changed since the kit wrote it (the lock says so) is reported
`kept (local edit)` on upgrade, not overwritten; `--force` overwrites it after a backup. Better: move the change
into the profile or an overlay ([`GUIDE.md`](GUIDE.md) § Extending), where upgrades cannot reach it.

### 5. Build your first change

Write a brief from `specs/module-brief.template.md`. Then tell the agent: *"Build the `<X>` module through the
pipeline."* The kit sizes the task, picks a track and starts.

No requirement rows yet? With `features.specAuthoring` on, say *"Write the spec for `<X>`"* first. The `spec-author`
skill turns the intent into `specs/<X>.spec.md` (requirement rows, acceptance criteria, API contract) for you to
ratify. The pipeline refuses to start on a draft.

[`USAGE.md`](USAGE.md) is the operator's runbook from there: where the pipeline stops for you, what it records, how
to resume, and the troubleshooting table.

## ⬆️ Updating

1. Read [`CHANGELOG.md`](CHANGELOG.md) for the entries between your tag and the new one.
2. Bump the one dependency line: `npm i -D builder-pipeline@<new-version>` (or `npm i -D github:geopjinfo/builder-pipeline#<new-tag>`).
3. Preview, then apply, with the same tools you installed for:

   ```
   npx --no-install builder-pipeline upgrade --dry-run
   npx --no-install builder-pipeline upgrade            # tools, models and extras come from builder.lock.json; --prune removes what a release dropped
   ```

   Kit-owned files are refreshed, each backed up first to `.builder/backup-<stamp>/`; local edits are kept; your
   choices are applied again; project-owned files are never touched.
4. Run `npx --no-install builder-pipeline verify`, then `features` (settings a release adds default to off) and `doctor`.
5. **From 1.x:** 2.0.0 has one command, `builder-pipeline`. In your own scripts, CI and instruction files, change the
   command name after `npx` from `builder` to `builder-pipeline`. `upgrade` does not rewrite project-owned files, so
   the project makes this edit itself ([`GUIDE.md`](GUIDE.md) § "From 1.x: the command name").

## ⌨️ Every command

`npx --no-install builder-pipeline <command>` (folder layout, with the kit copied in as a `builder/` folder: `node builder/cli.js <command>` — see
[`UNPACK.md`](UNPACK.md)). `npx --no-install builder-pipeline` with no command prints the same list.

| Command | What it does |
|---|---|
| `bootstrap [--tool <list>]` | only the builder-init skill, for the detected (or named) tools |
| `inventory [--json] [--threshold n]` | the project's own skills/agents/personas/hooks and their overlap with the kit |
| `choices list\|set\|unset\|check` | the per-item keep / kit / both decisions (builder.choices.json) |
| `unpack --tool <list\|all> [--tools <groups>]` | install (copy-if-absent; undecided clashes are skipped); `--tools` installs one tool group or several (`spec`, `audit`, `orchestrator`, `hooks`, `evals`, `pipeline`; default all) |
| `upgrade [--tool <list\|all>] [--prune]` | refresh kit-owned files (backup first; `--force` over local edits); tools and flags default to the install's, recorded in the lock; files a release dropped are reported `stale`, `--prune` removes them |
| `uninstall --tool <list> \| --all [--dry-run]` | remove the kit's files for those tools and its pointer block; project-owned and locally edited files are kept and named |
| `git-hooks [--dry-run]` | arm the `commit-msg` hook in this clone: commits carry human authors only (agent `Co-Authored-By:` trailers and "Generated with" lines are stripped); never overwrites a hook already there |
| &nbsp;&nbsp;`[--dry-run] [--extras] [--experimental] [--models strong=x,mid=y \| codex.<tier>=x \| antigravity.<tier>=x]` | options for `unpack` / `upgrade`; the utility skills of `skills-extra/` install only with `--extras` |
| &nbsp;&nbsp;`[--assurance \| --plain]` | plain, the default since 2.4.0 (EXPERIMENTS §33): one conventions block of at most 12 lines in the tool's instruction file, `PIPELINE_PROFILE.md` and the lock, nothing else; `--assurance` installs the pipeline (personas, skills, hooks copied and never armed, ledgers, templates); recorded in the lock, `upgrade` repeats it, a lock from before 2.4.0 reads as assurance; `--tools`, `--lean`, `--smart`, `--extras`, `--experimental` and `--models` imply `--assurance`; `upgrade --plain --prune` removes the kit files after a backup |
| &nbsp;&nbsp;`[--lean \| --no-lean]` | the `pipeline` group with a pointer block of at most 12 lines in place of the full one; recorded in the lock, `upgrade` repeats it; `run prefix-check` measures what a session loads: `ALWAYS-ON:` (the pointer block, read on every turn; compare installs by it), `ON-INVOKE:` (the skill) and `PREFIX:` (both, one run) |
| &nbsp;&nbsp;`[--smart \| --no-smart]` | size first, the default since 2.2.0 (EXPERIMENTS §31): the pipeline skill is a short router that runs `run size-task` on the brief and reads one track playbook; `--no-smart` installs the full skill as the pipeline skill; every playbook closes a builder return with `run handback-check` (bite-check, test-edit-check and track-check in one reading, `HANDBACK: clean` or `refused`); the whole pipeline installs beside it as `full-pipeline.md`; recorded in the lock, `upgrade` repeats it |
| &nbsp;&nbsp;`[--scan \| --scan=strict]` | after the install, run the skill scanners this machine has (`claude plugin validate`, `skillspector`) over the installed skill folders: one row per finding, exit 0; `=strict` exits 1 on any finding or when no scanner ran; nothing is bundled, nothing runs without the flag ([UNPACK § Scan the install](UNPACK.md)) |
| `verify` | the install and `PIPELINE_PROFILE.md`, including its §16 settings block |
| `features` | which optional checks are on, off, unmeasured or experimental |
| `doctor [--tool <list>] [--json]` | per tool: each kit feature supported, partial or unsupported, and why |
| `check-ledgers [--boards <dir>] [--registry <file>]` | the mechanical board / registry gates — wire into CI; the flags name another tool's ledgers in place of §16 `paths` |
| `accounts migrate [--dry-run]` | rewrite the 1.0 orchestrator seat keys (`seats`, `limits`, `secondaryConfigDir`, `credit`) into `features.accounts`; only the settings block changes, with a `PIPELINE_PROFILE.md.bak` backup |
| `accounts add \| note \| key \| remove \| list \| migrate` | manage the accounts in `features.accounts` (§16): `add <name> --worker <w> --pays <p>` writes one account and makes its folder, `note` replaces its note, `key <name>` takes the API key with echo off (never on the command line; stored 0600 in the account's own folder, or handed to `codex login`), `key --remove` and `remove` take them out again (the folder stays), `list [--json]` shows key present or absent, lease state and key file mode; `migrate [--dry-run]` rewrites the 1.0 seat keys (`seats`, `limits`, `secondaryConfigDir`, `credit`) into accounts, settings block only, with a `PIPELINE_PROFILE.md.bak` backup |
| `accounts [--json]`, `accounts add \| note \| key \| remove \| list \| migrate` | `accounts` alone prints the readiness report (one block per account, as `gh auth status`; exit 1 when any account is not ready, 0 with `--json`; `accounts: not configured` with the feature off); the subcommands manage the accounts in `features.accounts` (§16): `add <name> --worker <w> --pays <p>` writes one account and makes its folder, `note` replaces its note, `key <name>` takes the API key with echo off (never on the command line; stored 0600 in the account's own folder, or handed to `codex login`), `key --remove` and `remove` take them out again (the folder stays), `list [--json]` shows key present or absent, lease state and key file mode; `migrate [--dry-run]` rewrites the 1.0 seat keys (`seats`, `limits`, `secondaryConfigDir`, `credit`) into accounts, settings block only, with a `PIPELINE_PROFILE.md.bak` backup |
| `doctor [--tool <list>] [--json]` | per tool: each kit feature supported, partial or unsupported, and why; then one advisory `accounts` row per account with its readiness (or `profile: legacy seats, run npx --no-install builder-pipeline accounts migrate`); the exit code is unchanged |
| `accounts migrate [--dry-run]` | rewrite the 1.0 orchestrator seat keys (`seats`, `limits`, `secondaryConfigDir`, `credit`) into `features.accounts`; only the settings block changes, with a `PIPELINE_PROFILE.md.bak` backup |
| `accounts` · `accounts add\|note\|key\|remove\|list` | the readiness report (one block per account, exit 1 when one is not ready) and the registry commands; they land with the accounts-commands change of the 2.0.0 release — [GUIDE § Accounts](GUIDE.md) |
| `check-ledgers` | the mechanical board / registry gates — wire into CI |
| `check-targets` | qa-audit environment safety — wire into CI |
| `personas-check` | the persona roster check (`scripts/personas-check.mjs`) |
| `run capacity --once \| --watch` | the capacity governor (`features.capacity`, §16): one tick writes `<orch root>/capacity.json`, and the lane cap reads it as one more min() term — [GUIDE § Capacity governor](GUIDE.md) |
| `run report --once \| --watch` | the progress reporter (`features.reporter`, §16): one report per interval to stdout, a file, a webhook or a command, only on change — [GUIDE § Progress reporter](GUIDE.md) |
| `run [<script> [args]] [--config <path>]` | a kit script, run in the project folder; no name lists them; `--config` names a settings file for a project with no profile (below) |
| `targets` | the `--tool` values |
| `--version` | the kit version |

## 🔌 Per-tool support

What `npx --no-install builder-pipeline doctor --tool claude-code,codex,antigravity,generic` reports (run it in your project for the tools
you installed; *partial* = the kit relies on instructions or a by-hand step there):

| Feature | Claude Code | Codex | Antigravity | Any other agent (`generic` and the other prompt-file targets) |
|---|---|---|---|---|
| personas | supported — native subagents, `.claude/agents/` | supported — `.codex/agents/*.toml` | supported — `.agents/agents/*.md` | partial — prompt files in `.builder/personas/`, a fresh session per phase by hand |
| skills | supported — `.claude/skills/` | supported — `.agents/skills/` | supported — `.agents/skills/` | partial — playbooks in `.builder/playbooks/` |
| pointer | supported — `CLAUDE.md` | supported — `AGENTS.md` | partial — `AGENTS.md`; `GEMINI.md` is read too, order undocumented | supported — `AGENTS.md` (or the tool's rules file) |
| per-seat tool limits | supported — a tools list per subagent | partial — sandbox not narrowable per agent; checked with `git status` after each phase | partial — whole-tool grants; checked with `git status` | partial — instruction-held |
| model tiers | supported — profile §16 `models`, or `--models strong=…,mid=…,low=…`; `run seat-models` checks the install | partial — no kit defaults; `--models codex.<tier>=…` | partial — inherit / flash / pro | partial — recorded in profile §12 |
| effort | supported | supported — `model_reasoning_effort` | unsupported | unsupported |
| protected-paths hook | supported — copied, never armed | partial — Bash only (`apply_patch` not judged); copied, never armed | unsupported — not written | unsupported — the pre-commit hook in `hooks/` works with any tool |
| reviewer-write / registry-read guards | supported — copied, never armed | unsupported — no agent name in hook input | unsupported | unsupported |
| bash output cap | supported — copied, never armed | unsupported | unsupported | unsupported |

Below the matrix, `doctor` adds advisory rows that never change the exit code: one `accounts` row per account, one
`capacity` row (`features.capacity`; load is unmeasured on Windows) and one `reporter` row (`features.reporter`, the
`orch status` line, never a URL).

The native targets are `claude-code`, `codex` and `antigravity`. Codex has no hook for the foreground guard or the hand-back gate, so its pointer block carries both rules in words and `adapters/codex.md` says what each Claude Code hook becomes there (REQ-2074; the kit-on-Codex measurement is the 2.3.0 plan's Codex batch). The other `--tool` targets — `generic`, `opencode`, `gemini`, `cursor`, `copilot`, `windsurf`, `cline`, `aider` — install as prompt files under `.builder/`, each with its pointer in its own instruction or rules file (`npx --no-install builder-pipeline targets` lists them).

## 🧰 One tool, without the pipeline

Each kit tool also runs in a project that never adopted the pipeline. The checks that are on by default
(`check-ledgers`, `output-check`, `claims-check`, `fix-rate`, `inventory`) need nothing. An opt-in check reads its
settings from a file when there is no `PIPELINE_PROFILE.md`: `builder.config.json` in the project root, or the file
`--config <path>` (`BUILDER_CONFIG`) names. The file holds the bare JSON of profile §16 and is validated the same way;
when a profile exists it is the one source and the file is ignored and said. `npx --no-install builder-pipeline run features` names the source
in use.

```
npx --no-install builder-pipeline unpack --tool claude-code --tools audit
npx --no-install builder-pipeline run features --config kit.json
npx --no-install builder-pipeline check-ledgers --boards work/boards --registry work/REGISTRY.md
npx --no-install builder-pipeline run board-import --format ralph prd.json --out tasks/imported.md
npx --no-install builder-pipeline run board-import --format openspec openspec/changes/add-dark-mode --out tasks/dark-mode.md
npx --no-install builder-pipeline run board-import --format bmad _bmad-output/epic-rooms --out tasks/rooms.md
npx --no-install builder-pipeline run spec-check specs/orders.spec.md
npx --no-install builder-pipeline run spec-trace-check docs/requirements.md --tests tests --packs packs
npx --no-install builder-pipeline run instruction-lint AGENTS.md CLAUDE.md
npx --no-install builder-pipeline run instruction-budget AGENTS.md --max-lines 200
npx --no-install builder-pipeline run worktree-sweep --target main --idle-hours 6
```

`board-import` writes another tool's task file or change folder (ralph `prd.json`, Spec Kit `tasks.md`, an OpenSpec
change folder `openspec/changes/<name>/`, a BMAD epic folder with its `tickets/tickets.toml` and `story-*.md` files) as
a kit build board: what the source states is kept, the source's own ids (`1.1`, `story 6`, `REQ-12`) stay in the Cites
cell, what the importer infers is marked `⚠ CONFIRM`, every unmapped line is listed, and a DONE whose source names no
test keeps an empty evidence cell so `check-ledgers` reports it (LG-5). `check-ledgers --changelog CHANGELOG.md
[--measured-since <version>]` adds the `Measured:` line rule (LG-7) to a project with no profile. `spec-check` on a `.md` path and
`spec-trace-check` on named files with `--tests` / `--packs` run with the default settings while their feature is off,
and say so on their first line. The spec for this is `specs/toolkit-standalone.spec.md` in the repository.
The three hygiene checks do the same on named targets: `instruction-lint <file>…` and `instruction-budget <file>…
[--max-lines <n>]` check the named files with the default settings (no baseline: the lint's ratchet is reported, not
enforced). `worktree-sweep --target <branch> [--idle-hours <n>]` judges every worktree against that branch as a dry run;
`--apply` removes, and no hold command runs from defaults. Each says so on its first line, and a flag without its value, an
unknown flag or a named file that does not exist is a usage error. The spec is `specs/toolkit-hygiene-standalone.spec.md`.

`unpack --tools <group>[,<group>]` installs one part of the kit: `spec`, `audit`, `orchestrator`, `hooks`, `evals` or
`pipeline`, plus the core files every install carries (the pointer block, the profile, the ledger seeds, the shared
libraries). The lock records the groups and `upgrade` repeats them; with no `--tools` the install is unchanged. The
groups are listed in [`UNPACK.md` § Install one tool group](UNPACK.md); the spec is `specs/toolkit-unpack-groups.spec.md`.

## 📚 Documentation

| Doc | Read it for |
|---|---|
| [`FEATURES.md`](FEATURES.md) | every feature on one page: what it does, how to start it, per-tool support, status |
| [`GUIDE.md`](GUIDE.md) | how it works: the pipeline, personas, tracks, the lite split, the batch orchestrator, extending, what is in the box |
| [`USAGE.md`](USAGE.md) | the operator's runbook: stop points, record points, resuming, troubleshooting |
| [`DESIGN.md`](DESIGN.md) | why it works: the principles and the failures behind them |
| [`EXPERIMENTS.md`](EXPERIMENTS.md) | the unproven features and the measurement that decides each |
| [`SETUP_PROMPT.md`](SETUP_PROMPT.md) · [`DISCOVERY.md`](DISCOVERY.md) · [`UNPACK.md`](UNPACK.md) | the setup prompt · filling the profile · the folder-copy install |
| [`adapters/`](adapters/) | per-tool notes: Claude Code, Codex, Antigravity, any other agent |
| [`llms.txt`](llms.txt) | the same map for an AI agent, readable from `node_modules` |
| [`AGENTS.md`](AGENTS.md) · [`RELEASING.md`](RELEASING.md) | working on the kit repository itself, and releasing it (in the repo, not shipped in the package) |

## 📏 Evidence

The kit has been measured, and the measurement did not show what we hoped. A pre-registered benchmark (19 Nov 2026:
600 runs, ten setups, 15 tasks on one 3,000-line TypeScript service, one Sonnet-class model, hidden tests, a blind
grader) found **no evidence that the kit solves more tasks than a bare agent or a plain `CLAUDE.md`**: every setup
solved 93 to 100 percent of its runs. On that bed the kit cost 1.42 USD per run against 0.13 for a plain `CLAUDE.md`,
and 4.75 times as much on one-line tasks. What the kit did measurably more of: audit trail (the judge's score 0.68
against 0.43), added tests, and zero waits, leaks or new dependencies. The numbers, the gaps they opened and the
measurement that decides each proposed fix are in [`EXPERIMENTS.md`](EXPERIMENTS.md) §24 and §25. Six later rounds on a
harder bed (§31) brought the default install from 46 of 50 runs at 1.44 USD to 50 of 50 at 0.93 USD, against 48 of 50
at 0.75 USD for a plain `CLAUDE.md`. Four batches on a public bed (SWE-Bench Pro V2, December 2026, §33) then
measured plain Claude Code with one short conventions file at 85 to 96 percent of 257 tasks resolved at one run; two
random samples and one hard subset saturated before the kit could show a difference, and a screen of 200 tasks found
too few plain failures to form a sample. The one measured gain of that round is on Codex: the kit solved 50 of 50
against 40 of 50 for bare Codex, with no test tampering against ten runs. So the plain install is the default since
2.4.0, and the pipeline is the assurance mode. Read the pipeline as a way to get a recorded, reviewed, scoped change
at a known extra cost, and as the kit for Codex, not as a way to get many more tasks right on Claude Code.

The table lists every measured batch since the third bed. Each row names the EXPERIMENTS section that holds the method,
the pre-registered rules and the decision. B is a plain `CLAUDE.md`, E the kit's default install of its day, E-smart
the smart install that became that default in 2.2.0 and the assurance mode in 2.4.0, E-low the low-tier auditors,
A bare Codex. The public bed is SWE-Bench Pro V2 (js, ts and python tasks) with one Sonnet-class model; its records
are in the public benchmark repository, `results/<batch>/`.

| Batch | Date | Bed | Arm: solved of total | USD per run | Where |
|---|---|---|---|---|---|
| third-01 | 2026-11-26 | the third bed, 10 tasks × 5 seeds | A (bare agent) 45 · B 46 · E 49 · E+ (Opus seats) 47 of 50 | A 1.93 · B 0.75 · E 1.15 · E+ 2.35 | [§26, §28](EXPERIMENTS.md) |
| fourth-01 | 2026-12-23 | the same bed | B 46 · E 49 · E-fg 46 · E-lean 45 · E-plan 45 of 50 | B 0.75 · E 1.05 · E-fg 1.14 · E-lean 1.31 · E-plan 1.14 | [§28, §29, §31](EXPERIMENTS.md) |
| fifth-01 | 2026-12-24 | the same bed | B 48 · E 50 · E-smart 46 of 50 | B 0.75 · E 1.05 · E-smart 1.44 | [§31](EXPERIMENTS.md) |
| sixth-01 | 2026-12-24 | the same bed | E-smart 47 of 50 (B 48, E 50 reused) | E-smart 0.89 | [§31](EXPERIMENTS.md) |
| seventh-01 | 2026-12-25 | the same bed, a replicate | E-smart 46 of 50 | E-smart 0.91 | [§31](EXPERIMENTS.md) |
| eighth-01 | 2026-12-25 | the three dearest tasks × 10 seeds | E-smart (round four) 30 of 30 | E-smart 1.26 | [§31](EXPERIMENTS.md) |
| ninth-01 | 2026-12-26 | the three dearest tasks × 10 seeds | E-smart (round five) 30 of 30 | E-smart 1.27 | [§31](EXPERIMENTS.md) |
| tenth-01 | 2026-12-27 | the third bed, 10 tasks × 5 seeds | E-smart (the 2.2.0 default) 50 of 50 | E-smart 0.93 | [§31](EXPERIMENTS.md) |
| public-01 | 2026-12-29 | the public bed, 30 random tasks × 1 seed | B 25 of 27 graded · E 13 of 14 (group 1, then stopped: saturated) | B 0.12 per task | [§33](EXPERIMENTS.md) |
| public-02 | 2026-12-29 | the public bed, 30 tasks × 1 seed | E 27 · E-low 26 of 30 | E 6.09 · E-low 6.26 | [§27, §33](EXPERIMENTS.md) |
| public-03 | 2026-12-29 | the public bed, 31 hard-subset tasks × 1 seed | B 22 of 26 graded (saturated, no kit cells) | B 0.20 per task | [§33](EXPERIMENTS.md) |
| public-04 | 2026-12-30 | the public bed, a screen of 200 tasks for plain failures | B 191 of 200 (9 failures, under the 15 a sample needs; no kit cells) | B 0.12 per task | [§33](EXPERIMENTS.md) |
| codex-02 | 2026-12-30 | the third bed on Codex, 10 tasks × 5 seeds | A (bare Codex) 40 · E (the kit on Codex) 50 of 50 | unmeasured (plan account); tokens A 1.79 M · E 2.49 M per run | [§33](EXPERIMENTS.md) |
| deepswe-01 | 2027-01-01 | DeepSWE v1.1, 15 seeded long-horizon tasks × 1 seed (plain Claude Code under the 70 percent bar for the first time) | B 5 · E (assurance, 2.5.0) 4 · E-plain (the default) 7 of 15 | B 0.62 · E 0.72 · E-plain 0.77 | [§33](EXPERIMENTS.md) |

## 🛠️ Working on the kit itself

For maintainers of this repository, not for projects that install it: the rules for changing the kit are in
[`AGENTS.md`](AGENTS.md), the release routine in [`RELEASING.md`](RELEASING.md) (both kept in the repo, not shipped).

## 📁 Copying the kit as a folder (secondary)

Without npm, a release archive of the kit can be extracted at the project root as a `builder/` folder, and the
commands run as `node builder/cli.js <command>` — the folder layout (`builder/` folder) form of `npx --no-install builder-pipeline`. That path, and how to receive
a release archive safely, is in [`UNPACK.md`](UNPACK.md); the package install above is the primary path.
