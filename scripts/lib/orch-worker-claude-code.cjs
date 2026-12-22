'use strict';
/**
 * Credit-lane worker adapter — Claude Code (`features.orchestrator.credit.worker: "claude-code"`).
 *
 * Everything harness-specific about a headless credit worker lives here; orch-credit.cjs holds the guards that do
 * not depend on the harness (allow list, scope check, integrity check, caps, fallback chain, review hold). Another
 * harness gets its own adapter with the same exports.
 *
 *   start      `claude -p --output-format stream-json --verbose` with the prompt on STDIN. Never --bare (it would
 *              skip the repo's own fence hooks). --strict-mcp-config (no MCP servers), --setting-sources project
 *              (repo hooks stay; no user or local settings), --permission-mode dontAsk with an exact allow list,
 *              bypass mode disabled, --no-session-persistence, a per-job --max-budget-usd.
 *   key source the stream is read up to the system/init event. Its apiKeySource must be what the account should use:
 *              the API key for the credit lane, "none" (an OAuth login) for a plan account. Anything else — or a
 *              non-hook event before init — stops the worker before any model call. A plan account that would bill
 *              the key is stopped the same way.
 *   env        every CLAUDE* variable is dropped (an inherited one makes the child a nested session); the credit
 *              lane runs in a clean guard config dir; a plan account gets its own config dir (secondary) or the
 *              default (primary), and never the API key or an auth token. Values are never read or printed.
 *
 *   errors     `classifyError(response)` is the shared rule of scripts/lib/account-errors.cjs (REQ-306): LIMIT, BUDGET,
 *              OVERLOAD or AUTH with an until time; `errorResponse(result, stderr)` shapes a failed run's texts for it.
 *   pin        the `--settings` file every lane launch passes (REQ-404, D40): the account's own env block, its
 *              config dir and its baseUrl, plus `permissions.deny` for everything outside a path-root account's
 *              roots (REQ-402). Written into the run dir at 0600; it never carries a key or a key helper.
 *
 * Tests drive a stub binary through BUILDER_CREDIT_WORKER_BIN (tests/fixtures/orch/stub-worker.cjs).
 */
const fs = require('fs');
const path = require('path');
const { childEnv } = require('./worker-env.cjs');

const NAME = 'claude-code';
const API_KEY_VAR = 'ANTHROPIC_API_KEY';
const KEY_SOURCE = Object.freeze({ credit: API_KEY_VAR, secondary: 'none', primary: 'none' });
/** The harness's own config: never written by a credit job, whatever its scope says. */
const CONFIG_GLOBS = Object.freeze(['.claude/**', 'CLAUDE.md', '.mcp.json']);
const DEFAULT_GUARD_DIR = '.claude-credit-worker';
const DENIED_TEXT = /haven't granted|requested permissions|permission to use|denied|blocked by|hook error/i;

function settings({ allow, deny }) {
  return {
    autoMemoryEnabled: false,
    permissions: { allow, deny, defaultMode: 'dontAsk', disableBypassPermissionsMode: 'disable' },
  };
}

function args(t, settingsFile) {
  const out = [
    '-p', '--output-format', 'stream-json', '--verbose',
    '--model', t.model, '--max-budget-usd', String(t.budgetUsd),
    '--permission-mode', 'dontAsk', '--strict-mcp-config', '--setting-sources', 'project',
    '--settings', settingsFile, '--no-session-persistence',
  ];
  if (out.includes('--bare')) throw new Error('internal: --bare is never used (it skips the fence hooks)');
  return out;
}

/** The allow-list entries for a job: read tools, Edit/Write per glob, and whole named Bash commands (no wildcards). */
const allowEntries = ({ writeGlobs, commands }) => ['Read', 'Grep', 'Glob', ...writeGlobs.map((g) => `Edit(${g})`), ...writeGlobs.map((g) => `Write(${g})`), ...commands.map((c) => `Bash(${c})`)];
const denyEntries = ({ forbidden }) => forbidden.flatMap((g) => [`Edit(${g})`, `Write(${g})`]);

/**
 * The worker env. credit = the guard dir (the key stays, inherited from the shell — never read here);
 * secondary = `configDir` under home, key and token removed; primary = the default config dir, key and token removed.
 */
function env(base, home, account, { guardDir = DEFAULT_GUARD_DIR, secondaryConfigDir = null } = {}) {
  const out = {};
  for (const k of Object.keys(base)) if (!/^CLAUDE/i.test(k)) out[k] = base[k];
  if (account === 'credit') {
    out.CLAUDE_CONFIG_DIR = path.join(home, guardDir);
    return out;
  }
  for (const k of Object.keys(out)) if (/^ANTHROPIC_(API_KEY|AUTH_TOKEN)$/i.test(k)) delete out[k];
  if (account === 'secondary') {
    if (!secondaryConfigDir) throw new Error('refused: the secondary account has no config dir (features.orchestrator.secondaryConfigDir)');
    out.CLAUDE_CONFIG_DIR = path.join(home, secondaryConfigDir);
  }
  return out;
}

/**
 * The --settings pin of a lane launch. `accountSettings` is the parsed account settings file (or null); only its
 * `env` block is carried — never `apiKeyHelper`, hooks or anything else. `denyPaths` come from account-policy
 * denyPathsFor().
 */
function pin({ account = {}, configDir = null, accountSettings = null, denyPaths = [] }) {
  const env = {};
  const own = accountSettings && accountSettings.env && typeof accountSettings.env === 'object' && !Array.isArray(accountSettings.env) ? accountSettings.env : {};
  for (const [k, v] of Object.entries(own)) if (typeof v === 'string') env[k] = v;
  if (account.baseUrl) env.ANTHROPIC_BASE_URL = account.baseUrl;
  if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
  const out = { env };
  if (denyPaths && denyPaths.length) out.permissions = { deny: denyPaths.flatMap((p) => [`Read(${p})`, `Edit(${p})`, `Write(${p})`]) };
  return out;
}

/** The launch command with the pin: `{settings}` filled when the template names it, else `--settings "<file>"` appended. */
const withSettings = (command, pinFile) => (String(command).includes('{settings}') ? String(command).split('{settings}').join(pinFile) : `${command} --settings ${JSON.stringify(pinFile)}`);

/** Write the pin at 0600 (owner only). */
function writePin(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch (_) {
    /* a filesystem without modes */
  }
  return file;
}

/** A guard dir that carries user memory, plugins or MCP servers is refused (it would leak into the worker). */
function guardDirFaults(dir) {
  const faults = [];
  if (fs.existsSync(path.join(dir, 'CLAUDE.md'))) faults.push(`${dir}/CLAUDE.md exists (user memory)`);
  // claude >= 2.1.318 writes plugins/store/<name>_builtin-<hash>.json (a usage counter for its own built-in
  // CLAUDE.md/AGENTS.md plugin) on every run in this dir. That alone is not an installed plugin; anything else is.
  const builtinOnly = (pdir) => {
    const top = fs.readdirSync(pdir);
    if (top.length !== 1 || top[0] !== 'store') return false;
    const store = path.join(pdir, 'store');
    if (!fs.statSync(store).isDirectory()) return false;
    return fs.readdirSync(store, { withFileTypes: true }).every((e) => e.isFile() && /_builtin-[0-9a-f]+\.json$/i.test(e.name));
  };
  try {
    const pdir = path.join(dir, 'plugins');
    if (fs.readdirSync(pdir).length && !builtinOnly(pdir)) faults.push(`${dir}/plugins is not empty`);
  } catch (_) {
    /* none */
  }
  for (const f of ['settings.json', '.claude.json']) {
    let j = null;
    try {
      j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    } catch (_) {
      continue;
    }
    if (j && j.enabledPlugins && Object.keys(j.enabledPlugins).length) faults.push(`${dir}/${f} enables plugins`);
    if (j && j.mcpServers && Object.keys(j.mcpServers).length) faults.push(`${dir}/${f} declares MCP servers`);
  }
  return faults;
}

/** Judge the events seen so far. null = keep reading; 'ok' = init passed; otherwise the fault. */
function keySourceVerdict(events, expected = API_KEY_VAR) {
  for (const ev of events) {
    if (ev && ev.type === 'system' && ev.subtype === 'init') {
      return ev.apiKeySource === expected ? 'ok' : `apiKeySource is ${JSON.stringify(ev.apiKeySource)}, not ${expected} — worker stopped before any model call`;
    }
    if (!(ev && ev.type === 'system' && /^hook/.test(String(ev.subtype)))) {
      return `first non-hook stream event is ${ev && ev.type}/${ev && ev.subtype}, not system/init — worker stopped`;
    }
  }
  return events.length > 50 ? 'no system/init within 50 events — worker stopped' : null;
}

/** The job's cost from its own stream: the last result's total_cost_usd; $0 when refused at init before any model event; else null. */
function streamCost(events, keyFault) {
  const result = [...events].reverse().find((e) => e && e.type === 'result');
  if (result && typeof result.total_cost_usd === 'number' && Number.isFinite(result.total_cost_usd)) return result.total_cost_usd;
  if (keyFault && !events.some((e) => e && (e.type === 'result' || e.type === 'assistant'))) return 0;
  return null;
}

const resultOf = (events) => [...events].reverse().find((e) => e && e.type === 'result') || null;
const resultLine = (result) => (result && typeof result.result === 'string' ? result.result.split(/\r?\n/).reverse().find((l) => /^RESULT: /.test(l)) || null : null);
/** Did the run itself succeed (independent of the job's own RESULT line)? */
const runSucceeded = (result, exitCode) => !!result && !result.is_error && result.subtype === 'success' && exitCode === 0;
/** The API error texts of a failed run (for classification). */
const errorTexts = (result) => (result && result.is_error ? [String(result.result ?? ''), JSON.stringify(result.errors ?? '')] : []);

/** The shared exhaustion rule (REQ-306, D46): one of LIMIT, BUDGET, OVERLOAD, AUTH with `until`, or null. */
const classifyError = (response, opts) => require('./account-errors.cjs').classifyError(response, opts);
/** A failed run's texts as the response `classifyError` reads: the status code is read from "API Error: NNN" in them. */
const errorResponse = (result, stderrText = '') => ({ text: [...errorTexts(result), String(stderrText || '')].join('\n') });

/**
 * The two host stops (specs/pipeline-cost-5.spec.md REQ-2046, D169): a worker that Claude Code itself stopped, not a
 * verdict failure and not an account error. Since 2.1.337 a headless run exits 1 when auto mode could not check an
 * action; since 2.1.341 it stops before continuing a session another account or API key started. Neither is the row's
 * fault, and a retry on the same account repeats it, so the loop names the stop and ends the pass for a person.
 * Returns `STOPPED-UNCHECKED-ACTION`, `STOPPED-ACCOUNT-SWITCH` or null. A run that succeeded is never a host stop.
 */
const UNCHECKED_ACTION = /\bauto mode\b[^\n]{0,120}\b(check|verif)|\b(check|verif)\w*\b[^\n]{0,120}\bauto mode\b/i;
const ACCOUNT_SWITCH = /\bsession\b[^\n]{0,100}\b(another|a different|different)\b[^\n]{0,20}\b(account|api key|credentials?)\b|\b(another|a different) account'?s? session\b|--allow-account-switch|CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG/i;
function hostStop(result, stderrText = '', exitCode = null) {
  if (runSucceeded(result, exitCode)) return null;
  const text = [...errorTexts(result), result && typeof result.result === 'string' ? result.result : '', String(stderrText || '')].join('\n');
  if (!text.trim()) return null;
  if (UNCHECKED_ACTION.test(text)) return 'STOPPED-UNCHECKED-ACTION';
  if (ACCOUNT_SWITCH.test(text)) return 'STOPPED-ACCOUNT-SWITCH';
  return null;
}
const HOST_STOPS = Object.freeze(['STOPPED-UNCHECKED-ACTION', 'STOPPED-ACCOUNT-SWITCH']);

const describeInput = (i = {}) => String(i.command ?? i.file_path ?? i.path ?? i.pattern ?? JSON.stringify(i)).slice(0, 160);

/** Every denied action in the stream, de-duplicated by tool_use_id. */
function denials(events) {
  const uses = new Map();
  const out = new Map();
  for (const ev of events) {
    const content = ev && ev.message && Array.isArray(ev.message.content) ? ev.message.content : [];
    if (ev.type === 'assistant') for (const c of content) if (c.type === 'tool_use') uses.set(c.id, c);
    if (ev.type === 'user') {
      for (const c of content) {
        if (c.type !== 'tool_result' || !c.is_error) continue;
        const text = Array.isArray(c.content) ? c.content.map((x) => x.text || '').join(' ') : String(c.content || '');
        if (!DENIED_TEXT.test(text)) continue;
        const u = uses.get(c.tool_use_id);
        out.set(c.tool_use_id, `${u ? u.name : 'tool'}: ${u ? describeInput(u.input) : '?'}`);
      }
    }
    if (ev.type === 'result' && Array.isArray(ev.permission_denials)) {
      for (const d of ev.permission_denials) out.set(d.tool_use_id || `${d.tool_name}:${describeInput(d.tool_input)}`, `${d.tool_name}: ${describeInput(d.tool_input)}`);
    }
  }
  return [...out.values()];
}

/** The worker binary as an absolute path (never a bare name: a cwd-first lookup would run a worker-written file). */
function resolveBin(envIn = process.env) {
  if (envIn.BUILDER_CREDIT_WORKER_BIN) {
    const b = envIn.BUILDER_CREDIT_WORKER_BIN;
    if (!path.isAbsolute(b) || !fs.existsSync(b)) throw new Error(`refused: BUILDER_CREDIT_WORKER_BIN must be an absolute path to an existing file (${b})`);
    return b;
  }
  for (const d of String(envIn.PATH || envIn.Path || '').split(path.delimiter).filter((p) => p && path.isAbsolute(p))) {
    const exe = path.join(d, process.platform === 'win32' ? 'claude.exe' : 'claude');
    if (fs.existsSync(exe)) return exe;
    const shimmed = path.join(d, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
    if (fs.existsSync(path.join(d, 'claude.cmd')) && fs.existsSync(shimmed)) return shimmed;
  }
  throw new Error('refused: no claude executable on an absolute PATH entry');
}

/**
 * The session id a background-launch log names (`claude --bg …`, used by a secondary-seat launchCommand script).
 * `--resume <id>` WITH flags starts a COPY and prints a note that the old session keeps its own saved options and the
 * flags started a copy as <new> (the id may wrap to the next line), before or after `backgrounded · <new> · <name>`.
 * Taking the first id recorded the OLD session, whose `done` stalled the lane at once. Order: the copy id, else the
 * backgrounded id, else a full uuid. A log that shows the note but not yet its copy id is not ready (null) — the old
 * id is never returned. Check the wording against your CLI version.
 */
function launchSessionId(text) {
  const t = String(text || '');
  const id = String.raw`([0-9a-f]{8}(?:-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?)(?![0-9a-f])`;
  const copy = new RegExp(String.raw`started a copy as\s+${id}`).exec(t);
  if (copy) return copy[1];
  const bg = new RegExp(String.raw`backgrounded\W+${id}`).exec(t);
  if (bg) return bg[1];
  if (/keeps its own saved options/.test(t)) return null;
  const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(t);
  return uuid ? uuid[0] : null;
}

/** A launch log as text: PowerShell's `*>` writes UTF-16LE with a BOM; anything else is read as UTF-8. */
function readLaunchLog(file) {
  const b = fs.readFileSync(file);
  if (b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString('utf16le');
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return b.subarray(3).toString('utf8');
  return b.toString('utf8');
}

// ---------------------------------------------------------------------------------------------------------------------
// Account mode (plan M6, REQ-601, REQ-603 to REQ-605). A lane on a `features.accounts` account: allowlisted env, the
// account's config dir, runner-owned clocks (worker-runner.cjs), a structured verdict (worker-verdict.cjs) and a gate
// hook in the `--settings` pin. The credit-lane exports above are unchanged.
// ---------------------------------------------------------------------------------------------------------------------

/** The text every kit hook entry carries, so it can be found and removed again (REQ-605). */
const KIT_HOOK_MARKER = 'builder-pipeline-lane-gate';
const PERMISSION_MODES = Object.freeze(['dontAsk', 'default', 'acceptEdits', 'plan']);

/**
 * The launch argv of an account lane (REQ-603, REQ-604). `maxTurns` and an absolute `settingsFile` are required;
 * the pin's path comes from the launch options (the preflight writes it), never from here. Never --bare, never
 * bypass permissions.
 */
function launchArgs({ model, maxTurns, permissionMode = 'dontAsk', settingsFile, schema, budgetUsd = null }) {
  if (!(Number.isInteger(maxTurns) && maxTurns > 0)) throw new Error(`refused: maxTurns must be a positive integer (REQ-305; got ${JSON.stringify(maxTurns)})`);
  if (typeof settingsFile !== 'string' || !path.isAbsolute(settingsFile)) throw new Error(`refused: the --settings pin must be an absolute path (got ${JSON.stringify(settingsFile)})`);
  if (!PERMISSION_MODES.includes(permissionMode)) throw new Error(`refused: permissionMode must be one of ${PERMISSION_MODES.join(' | ')}`);
  if (!schema || typeof schema !== 'object') throw new Error('refused: a result schema is required (--json-schema, REQ-604)');
  const out = ['-p', '--output-format', 'stream-json', '--verbose'];
  if (model) out.push('--model', String(model));
  out.push('--max-turns', String(maxTurns), '--permission-mode', permissionMode, '--permission-prompts', 'none', '--settings', settingsFile, '--json-schema', JSON.stringify(schema), '--strict-mcp-config', '--no-session-persistence');
  if (budgetUsd !== null && budgetUsd !== undefined) out.push('--max-budget-usd', String(budgetUsd));
  if (out.includes('--bare') || out.includes('--dangerously-skip-permissions')) throw new Error('internal: a bypass flag is never used');
  return out;
}

/** The child env of an account lane: the allowlist, the account block and CLAUDE_CONFIG_DIR (REQ-601). */
const accountEnv = (parent, { configDir, accountEnv: block = {} }) => childEnv(parent, { worker: NAME, configDir, accountEnv: block });

/** The structured verdict of a run: the result event's `structured_output`, else its `result` text when that is JSON, else null. */
function structuredVerdict(events) {
  const r = resultOf(events);
  if (!r) return null;
  if (r.structured_output && typeof r.structured_output === 'object') return r.structured_output;
  if (typeof r.result === 'string') {
    try {
      const v = JSON.parse(r.result);
      return v && typeof v === 'object' ? v : null;
    } catch (_) {
      return null;
    }
  }
  return null;
}

const shellQuote = (s) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${String(s).replace(/'/g, `'\\''`)}'`);

/**
 * The hook entries of a lane's `--settings` pin: TaskCompleted and Stop both run the lane's gate through
 * hooks/claude-code/lane-gate.cjs; exit 2 refuses the completion (REQ-605). Every entry carries the marker.
 */
function gateHookEntries({ gateCommand, hookScript, timeoutSeconds = 1200 }) {
  if (typeof gateCommand !== 'string' || !gateCommand.trim()) throw new Error('refused: the lane gate command is required (REQ-605)');
  if (typeof hookScript !== 'string' || !path.isAbsolute(hookScript)) throw new Error('refused: the gate hook script must be an absolute path');
  const command = `node ${shellQuote(hookScript)} --gate ${shellQuote(gateCommand)} --marker ${KIT_HOOK_MARKER}`;
  const entry = () => [{ hooks: [{ type: 'command', command, timeout: timeoutSeconds }] }];
  return { TaskCompleted: entry(), Stop: entry() };
}

const isKitHook = (h) => !!h && typeof h.command === 'string' && h.command.includes(KIT_HOOK_MARKER);

/** `hooks` without the kit's entries; an event left with no entry is dropped. */
function removeKitHooks(hooks) {
  const out = {};
  for (const [event, groups] of Object.entries(hooks || {})) {
    const kept = (Array.isArray(groups) ? groups : [])
      .map((g) => ({ ...g, hooks: (Array.isArray(g.hooks) ? g.hooks : []).filter((h) => !isKitHook(h)) }))
      .filter((g) => g.hooks.length);
    if (kept.length) out[event] = kept;
  }
  return out;
}

module.exports = {
  NAME, API_KEY_VAR, KEY_SOURCE, CONFIG_GLOBS, DEFAULT_GUARD_DIR,
  settings, args, allowEntries, denyEntries, env, guardDirFaults, keySourceVerdict, streamCost, resultOf, resultLine, runSucceeded, errorTexts, errorResponse, classifyError, hostStop, HOST_STOPS, denials, resolveBin,
  launchSessionId, readLaunchLog, pin, withSettings, writePin,
  KIT_HOOK_MARKER, PERMISSION_MODES, launchArgs, accountEnv, structuredVerdict, gateHookEntries, isKitHook, removeKitHooks,
};
