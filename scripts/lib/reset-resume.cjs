'use strict';
/**
 * The reset time a seat's output names (specs/reset-resume-cost-pr.spec.md REQ-2075, D221).
 *
 * A limited account answers with the time its window resets: `resets_at` in a JSON body (epoch seconds or ISO),
 * under `usage_limit`, under `error`, or in a `rate_limits` list of windows; or a usage line in words ("usage limit
 * reached, resets at 15:00 UTC", "resets in 2 hours"). The 429 back-off never reads it, so a retry one minute later
 * hits the same wall. This reader turns any of those shapes into one ISO time, or null.
 *
 * RULES. A time in the past, or one that does not parse, is null: the caller falls back to its back-off. A prose
 * time counts only on a line that also names a limit, so a plain "resumes at 9" in a result is not a hold. In a
 * `rate_limits` list the window with the highest `used_percent` is the one that stopped the seat; with no
 * percentages the earliest future reset wins (the shortest window resets first, and a wrong pick costs one retry).
 * Pure: no file, no process. `features.orchestrator.resetResume` decides whether anyone calls it.
 */
const errors = require('./account-errors.cjs');

const RESET_KEY = /^(resets?_?at|resets?At|budget_?reset_?at|budgetResetAt|retry_?at|retryAt)$/;
const LIMIT_TEXT = /\b(usage limit|rate limit|rate_limit|limit reached|limit exceeded|too many requests|hit your limit|out of (usage|messages)|\b429\b)/i;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Milliseconds for epoch seconds, epoch milliseconds or an ISO string; NaN otherwise. */
function msOf(v) {
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (v > 1e9 && v < 1e11) return v * 1000; // unix seconds
    if (v >= 1e11) return v; // unix milliseconds
    return NaN;
  }
  if (typeof v === 'string' && /\d{4}-\d{2}-\d{2}/.test(v)) return Date.parse(v);
  return NaN;
}

/** Every reset candidate in an object: { ms, used } — `used` from a sibling percentage when the row has one. */
function candidates(obj, out = [], depth = 0) {
  if (!isObject(obj) || depth > 6) return out;
  const used = [obj.used_percent, obj.used_percentage, obj.usedPercent].map(Number).find((n) => Number.isFinite(n));
  for (const [k, v] of Object.entries(obj)) {
    if (RESET_KEY.test(k)) {
      const ms = msOf(v);
      if (Number.isFinite(ms)) out.push({ ms, used: used === undefined ? null : used });
    } else if (Array.isArray(v)) v.forEach((x) => candidates(x, out, depth + 1));
    else if (isObject(v)) candidates(v, out, depth + 1);
  }
  return out;
}

/** The one time among candidates: the highest `used_percent` when any row carries one, else the earliest future. */
function pick(cands, now) {
  const future = cands.filter((c) => c.ms > now);
  if (!future.length) return null;
  const measured = future.filter((c) => c.used !== null);
  if (measured.length) return measured.sort((a, b) => b.used - a.used || a.ms - b.ms)[0].ms;
  return future.sort((a, b) => a.ms - b.ms)[0].ms;
}

/**
 * The reset time a seat's output names, as ISO, or null.
 * @param {string|object|null} input  a result file's text (JSON lines or prose), a stream event, or a parsed body
 * @param {{ now?: number }} [opts]
 */
function resetTimeOf(input, { now = Date.now() } = {}) {
  if (input === null || input === undefined) return null;
  if (isObject(input)) {
    const ms = pick(candidates(input), now);
    return ms === null ? null : new Date(ms).toISOString();
  }
  const text = String(input);
  const cands = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith('{') || t.startsWith('[')) {
      try {
        const j = JSON.parse(t);
        candidates(j, cands);
        if (isObject(j)) for (const v of Object.values(j)) if (typeof v === 'string' && LIMIT_TEXT.test(v)) prose(v, cands, now);
        continue;
      } catch { /* not a JSON line: read it as words */ }
    }
    if (LIMIT_TEXT.test(t)) prose(t, cands, now);
  }
  if (!cands.length && LIMIT_TEXT.test(text)) prose(text, cands, now);
  const ms = pick(cands, now);
  return ms === null ? null : new Date(ms).toISOString();
}

function prose(text, cands, now) {
  const iso = errors.parseResetTime(text, now);
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isFinite(ms)) cands.push({ ms, used: null });
}

/** The hold a seat's output asks for under the key: { until, reason: 'resets_at' } or null. */
function holdOf(input, { enabled = false, now = Date.now() } = {}) {
  if (enabled !== true) return null;
  const until = resetTimeOf(input, { now });
  return until ? { kind: 'LIMIT', until, reason: 'resets_at' } : null;
}

const on = (cfg) => !!cfg && cfg.resetResume === true;

module.exports = { resetTimeOf, holdOf, on, LIMIT_TEXT };
