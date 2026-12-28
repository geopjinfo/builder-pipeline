'use strict';
/**
 * `unpack --scan` / `upgrade --scan` — run the skill scanners this machine has over the installed skill folders
 * (specs/plan-approval-scan.spec.md REQ-2078, D218).
 *
 * WHY. A skill file is instruction text an agent follows, and a scanner reads it for the shapes that have carried
 * attacks: a shell pipe from the network, an instruction to ignore the user, a read of a key file. The kit bundles no
 * scanner (zero dependencies) and runs none unless asked: the published detection of static skill scanners varies by
 * scanner and falls under ten percent against packed payloads, so a scan that ran by default and blocked nothing would
 * read as safety it does not give. `--scan` is advisory and exits 0; `--scan=strict` exits 1 on any finding, and on a
 * run where no scanner was found, because a gate that ran nothing is not a pass.
 *
 * THE SCANNERS. `claude plugin validate <dir> --json` (the Claude Code CLI) checks the skill, agent and command files
 * of a directory for shape: frontmatter, names, fields the runtime refuses. `skillspector scan <dir> --recursive
 * --no-llm --format json` (NVIDIA SkillSpector) runs its static rules over every skill folder under <dir>. Each is
 * looked up on PATH; one that is absent prints `not on PATH — not run`. The output of either is read as JSON when
 * it parses, else line by line.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const MODES = ['advisory', 'strict'];
const TIMEOUT_MS = 10 * 60 * 1000;
const MAX_BUFFER = 64 * 1024 * 1024;

const SCANNERS = [
  {
    name: 'claude plugin validate',
    bin: 'claude',
    args: (dir) => ['plugin', 'validate', dir, '--json'],
    parse: parseClaude,
  },
  {
    name: 'skillspector',
    bin: 'skillspector',
    args: (dir) => ['scan', dir, '--recursive', '--no-llm', '--format', 'json'],
    parse: parseSkillspector,
  },
];

/** `--scan` → advisory, `--scan=strict` → strict, absent → null; any other value throws with the usage line. */
function modeOf(argv) {
  const flag = argv.find((a) => a === '--scan' || a.startsWith('--scan='));
  if (!flag) return null;
  const value = flag === '--scan' ? 'advisory' : flag.slice('--scan='.length);
  if (!MODES.includes(value)) throw new Error(`--scan takes no value or =strict (got --scan=${value})`);
  return value;
}

/** The first executable named `bin` on PATH (Windows: with its .cmd, .exe or .bat suffix), or null. */
function onPath(bin, env = process.env) {
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32' ? ['.cmd', '.exe', '.bat', ''] : [''];
  for (const dir of dirs) for (const ext of exts) {
    const p = path.join(dir, bin + ext);
    try { if (fs.statSync(p).isFile()) return p; } catch { /* next */ }
  }
  return null;
}

/** The skills directories the install wrote for `tools`, relative to `cwd`, existing ones only, deduplicated. */
function targets(cwd, tools, adapters) {
  const out = [];
  for (const tool of tools) {
    const a = adapters[tool];
    if (!a || typeof a.skillPath !== 'function') continue;
    const dir = path.dirname(path.dirname(a.skillPath('x'))).replace(/\\/g, '/');
    if (!out.includes(dir) && fs.existsSync(path.join(cwd, dir))) out.push(dir);
  }
  if (!out.length && fs.existsSync(path.join(cwd, '.builder', 'skills'))) out.push('.builder/skills');
  return out;
}

/** An error or warning entry as one line: a string as it is; an object's message with its field path, when it has one. */
const text = (v) => {
  if (typeof v === 'string') return v;
  if (!v || typeof v !== 'object') return String(v);
  const message = String(v.message ?? v.text ?? v.title ?? JSON.stringify(v));
  return v.path && !message.includes(String(v.path)) ? `${message} (${v.path})` : message;
};

/** `claude plugin validate --json`: one finding per error and warning of each file (and of the manifest). */
function parseClaude(report, dir) {
  const out = [];
  const take = (owner, file) => {
    for (const e of owner?.errors || []) out.push({ severity: 'error', file, message: text(e) });
    for (const w of owner?.warnings || []) out.push({ severity: 'warning', file, message: text(w) });
  };
  if (report.manifest) take(report.manifest, report.target || dir);
  for (const c of Array.isArray(report.contents) ? report.contents : []) take(c, c?.file || report.target || dir);
  if (!out.length && report.success === false) out.push({ severity: 'error', file: report.target || dir, message: 'Validation failed (no error listed in the report)' });
  return out;
}

/** SkillSpector JSON: every object that carries a severity and a title, rule or message, wherever it sits. */
function parseSkillspector(report, dir) {
  const out = [];
  const seen = new Set();
  const walk = (v, file) => {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) { for (const x of v) walk(x, file); return; }
    const here = typeof v.skill_path === 'string' ? v.skill_path : typeof v.skill === 'string' ? v.skill : file;
    const title = v.title ?? v.message ?? v.description ?? v.name;
    const rule = v.rule_id ?? v.rule;
    if (typeof v.severity === 'string' && (title !== undefined || rule !== undefined) && (v.title !== undefined || v.rule !== undefined || v.rule_id !== undefined || v.message !== undefined)) {
      const loc = v.location && typeof v.location === 'object' ? [v.location.file ?? v.location.path, v.location.line].filter((x) => x !== undefined && x !== null).join(':') : v.location ?? v.file ?? v.path;
      const message = rule !== undefined && title !== undefined && !String(title).includes(String(rule)) ? `${rule}: ${title}` : String(title ?? rule);
      out.push({ severity: String(v.severity).toLowerCase(), file: loc ? String(loc) : here, message });
      return;
    }
    for (const k of Object.keys(v)) walk(v[k], here);
  };
  walk(report, dir);
  return out;
}

/** Findings from a scanner's output: its JSON through `parse`, else (exit 1) one per non-empty output line. */
function findingsOf(scanner, result, dir) {
  const stdout = String(result.stdout || '');
  const stderr = String(result.stderr || '');
  const start = stdout.indexOf('{');
  if (start !== -1) {
    try {
      return scanner.parse(JSON.parse(stdout.slice(start)), dir);
    } catch { /* not JSON: read the lines */ }
  }
  if (result.status === 0) return [];
  const lines = `${stdout}\n${stderr}`.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [{ severity: 'error', file: dir, message: `exit ${result.status} with no output` }];
  return lines.map((l) => ({ severity: result.status === 1 ? 'finding' : 'error', file: dir, message: l }));
}

/**
 * Run every scanner on PATH over `dirs`.
 * @returns {{ ran: string[], skipped: string[], findings: Array<{scanner:string, severity:string, file:string, message:string}>, errors: string[] }}
 */
function scan({ cwd, dirs, env = process.env, spawn = spawnSync, scanners = SCANNERS }) {
  const out = { ran: [], skipped: [], findings: [], errors: [] };
  for (const s of scanners) {
    const exe = onPath(s.bin, env);
    if (!exe) { out.skipped.push(s.name); continue; }
    out.ran.push(s.name);
    for (const dir of dirs) {
      // Node refuses to spawn a .cmd or .bat shim without a shell (CVE-2024-27980, EINVAL); npm installs `claude` as one on
      // Windows, so those go through cmd.exe with every argument quoted, as cli/bootstrap.cjs does for npm.
      const shim = /\.(?:cmd|bat)$/i.test(exe);
      const args = shim ? s.args(dir).map((a) => `"${a}"`) : s.args(dir);
      const r = spawn(shim ? `"${exe}"` : exe, args, { cwd, env, encoding: 'utf8', windowsHide: true, shell: shim, timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER });
      if (r.error) { out.errors.push(`${s.name}: ${r.error.message}`); continue; }
      for (const f of findingsOf(s, r, dir)) out.findings.push({ scanner: s.name, ...f });
    }
  }
  return out;
}

/** The lines the install prints for a scan, and whether a strict run passes. */
function report(result, mode) {
  const lines = [];
  for (const name of result.skipped) lines.push(`scan: ${name} not on PATH — not run`);
  for (const e of result.errors) lines.push(`scan: ${e}`);
  for (const f of result.findings) lines.push(`scan: ${f.scanner} — ${f.severity} — ${f.file} — ${f.message}`);
  const n = result.findings.length;
  lines.push(`scan: ${n} finding${n === 1 ? '' : 's'} from ${result.ran.length} scanner${result.ran.length === 1 ? '' : 's'}${result.ran.length ? ` (${result.ran.join(', ')})` : ''}${mode === 'strict' ? ' — strict' : ' — advisory'}`);
  let ok = true;
  if (mode === 'strict') {
    if (!result.ran.length) { lines.push('scan: strict — no scanner ran, so nothing was checked: exit 1 (install a scanner or drop =strict)'); ok = false; }
    if (n || result.errors.length) ok = false;
  }
  return { lines, ok };
}

module.exports = { MODES, SCANNERS, modeOf, onPath, targets, scan, report, findingsOf, parseClaude, parseSkillspector };
