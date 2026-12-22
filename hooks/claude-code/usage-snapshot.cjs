#!/usr/bin/env node
/**
 * Status-line command — a subscription account's usage windows, written beside the account. CLAUDE CODE ONLY.
 *
 * WHY. A Claude Code subscription has no gateway snapshot and `claude -p "/usage"` prints no percentage any more,
 * so the accounts assessment read a subscription's usage from nothing (KIT-DEF-8) and the capacity governor could not
 * hold a lane before the window closed. The status line is the one place the host reports the windows without a
 * model turn: its JSON carries `rate_limits.five_hour` and `rate_limits.seven_day`, each with `used_percentage`
 * and `resets_at`, for Pro, Max and Ultra subscribers, in interactive sessions, after the first response
 * (specs/accounts-usage-2.spec.md REQ-2047, D171). `accounts install` composes this command into a subscription
 * account's own `settings.json` with `features.usageWindows` on (REQ-2049); the person's sessions on that account
 * write the file, the readers read it (REQ-2048).
 *
 * THE FILE. `--out <file>` gets `{ kind: "statusline", at, version, model, fiveHour: { usedPercent, resetsAt },
 * sevenDay: { … } | null, spendLimit?, promptCache?: { hitRatio, misses, requests } }`: ISO times, numbers, and the
 * two names the host gives (its version, the model id). Nothing else from the input is copied. Written beside and
 * renamed, so a reader never sees a half file. Without `rate_limits` nothing is written.
 *
 * THE LINE. stdout is the status line the host shows: `usage 5h 23 % (resets 19:00) · 7d 41 % · cache 0.87`, or
 * `usage: unmeasured`. A failure prints `usage: not written (<why>)`. The exit is always 0: a status line that fails
 * is a status line the host stops calling.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** `resets_at` is epoch seconds (the host's form) or an ISO string; null when unreadable. */
function isoOf(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  if (typeof v === 'string' && Number.isFinite(Date.parse(v))) return new Date(Date.parse(v)).toISOString();
  return null;
}

const window = (w) => (isObject(w) && num(w.used_percentage) !== null ? { usedPercent: Math.round(num(w.used_percentage) * 10) / 10, resetsAt: isoOf(w.resets_at) } : null);

/** The snapshot of one status-line input, or null when it carries no window. Pure. */
function parse(input, at = Date.now()) {
  if (!isObject(input) || !isObject(input.rate_limits)) return null;
  const fiveHour = window(input.rate_limits.five_hour);
  const sevenDay = window(input.rate_limits.seven_day);
  if (!fiveHour && !sevenDay) return null;
  const out = {
    kind: 'statusline',
    at: isoOf(at) || new Date().toISOString(),
    version: typeof input.version === 'string' ? input.version.slice(0, 40) : null,
    model: isObject(input.model) && typeof input.model.id === 'string' ? input.model.id.slice(0, 80) : typeof input.model === 'string' ? input.model.slice(0, 80) : null,
    fiveHour,
    sevenDay,
  };
  const spend = isObject(input.spend_limit) ? num(input.spend_limit.used_percentage) : null;
  if (spend !== null) out.spendLimit = { usedPercent: spend, resetsAt: isoOf(input.spend_limit.resets_at) };
  const pc = input.prompt_cache;
  out.promptCache = isObject(pc) ? { hitRatio: num(pc.hit_ratio), misses: num(pc.misses), requests: num(pc.requests) } : null;
  return out;
}

const hhmm = (iso) => (iso ? iso.slice(11, 16) : null);

/** The one-line status text for a snapshot. */
function render(s) {
  if (!s) return 'usage: unmeasured';
  const parts = [];
  if (s.fiveHour) parts.push(`5h ${s.fiveHour.usedPercent} %${s.fiveHour.resetsAt ? ` (resets ${hhmm(s.fiveHour.resetsAt)})` : ''}`);
  if (s.sevenDay) parts.push(`7d ${s.sevenDay.usedPercent} %${!s.fiveHour && s.sevenDay.resetsAt ? ` (resets ${hhmm(s.sevenDay.resetsAt)})` : ''}`);
  if (s.promptCache && num(s.promptCache.hitRatio) !== null) parts.push(`cache ${s.promptCache.hitRatio.toFixed(2)}`);
  return `usage ${parts.join(' · ')}`;
}

/** Write beside, then rename: a reader sees the old file or the new one, never a half one. */
function writeAtomic(file, text) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--out');
  const out = i !== -1 && argv[i + 1] ? path.resolve(argv[i + 1]) : null;
  let line = 'usage: unmeasured';
  try {
    const input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
    const s = parse(input, Date.now());
    line = render(s);
    if (s && out) {
      try {
        writeAtomic(out, `${JSON.stringify(s, null, 2)}\n`);
      } catch (e) {
        line = `usage: not written (${e && e.code ? e.code : 'error'})`;
      }
    }
  } catch {
    line = 'usage: unmeasured (unreadable input)';
  }
  process.stdout.write(`${line}\n`);
  process.exit(0);
}

module.exports = { parse, render, writeAtomic };
