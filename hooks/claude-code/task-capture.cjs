#!/usr/bin/env node
/**
 * UserPromptSubmit hook — the first prompt of a session is kept byte for byte, so that the brief is the task.
 * CLAUDE CODE ONLY.
 *
 * WHY. The router (specs/pipeline-smart.spec.md, REQ-2062) tells the orchestrator to write a text task into brief.md
 * verbatim. In 32 of 100 smart cells on the third bed it wrote a summary of 160 to 3,300 characters instead, the
 * builder read that summary in half the cells, and the sizer read a different text run to run (the same task sized the
 * same way in 21 of 50 cells). Nothing the orchestrator retypes is the task. A hook that runs before the model sees the
 * prompt can keep the prompt itself (specs/pipeline-smart-4.spec.md REQ-2065, D203).
 *
 * THE RULE. With `features.taskCapture` on, the first prompt of a session is written to
 * `<paths.logs>/tasks/<session_id>.md`. When no pipeline run is open (the foreground guard's `openRuns` reading) it is
 * also copied to `<paths.runs>/task.md`, which the router's step 1 copies into brief.md. A later prompt of the same
 * session changes neither file: the session's file exists, so the hook does nothing. An empty prompt writes nothing.
 * The tasks folder lives under `paths.logs`, never under `paths.runs`: a folder under the runs path reads as a run to
 * the guards and would open them for `openHours`.
 *
 * Protocol: stdin JSON (`prompt`, `session_id`, `cwd`); nothing on stdout; exit 0 always. The key off, no trusted
 * profile or a failure in the hook writes nothing. Copied, never armed: a person adds the `UserPromptSubmit` entry
 * (adapters/claude-code.md § Settings).
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_OPEN_HOURS = 12;
/** A session id as a file name: letters, digits, dot, dash and underscore; anything else is dropped. */
const safeName = (id) => String(id ?? '').replace(/[^\w.-]/g, '').slice(0, 120) || 'session';

/** The open-run reading of the foreground guard, shared so that every hook agrees on "a run is open". */
function openRuns(root, runs, openHours, now) {
  const p = path.join(__dirname, 'foreground-guard.cjs');
  if (fs.existsSync(p)) return require(p).openRuns(root, runs, openHours, now);
  process.stderr.write('task-capture: foreground-guard.cjs is missing beside this hook; task.md is not written (a run may be open)\n');
  return null;
}

/**
 * @param {object} input     the hook input (`prompt`, `session_id`, `cwd`)
 * @param {object} settings  merged pipeline settings (`features.taskCapture`, `paths.logs`, `paths.runs`)
 * @param {{ root?: string, now?: number }} [options]
 * @returns {{ written: string[] }}  the files written, in order
 */
function decide(input, settings, { root = process.cwd(), now = Date.now() } = {}) {
  const written = [];
  if (!input || typeof input !== 'object') return { written };
  const feature = settings?.features?.taskCapture;
  const state = feature?.state ?? 'experimental-off';
  if (!/^(on|experimental-on)$/.test(state)) return { written };
  const prompt = typeof input.prompt === 'string' ? input.prompt : '';
  if (!prompt.trim()) return { written };
  const logs = String(settings?.paths?.logs ?? 'logs');
  const runs = String(settings?.paths?.runs ?? '.pipeline');
  const sessionFile = path.resolve(root, logs, 'tasks', `${safeName(input.session_id)}.md`);
  if (fs.existsSync(sessionFile)) return { written };
  fs.mkdirSync(path.dirname(sessionFile), { recursive: true });
  fs.writeFileSync(sessionFile, prompt);
  written.push(sessionFile);
  const openHours = Number(settings?.features?.foregroundGuard?.openHours) > 0 ? Number(settings.features.foregroundGuard.openHours) : DEFAULT_OPEN_HOURS;
  const open = openRuns(root, runs, openHours, now);
  if (open === null || open.length) return { written };
  const taskFile = path.resolve(root, runs, 'task.md');
  fs.mkdirSync(path.dirname(taskFile), { recursive: true });
  fs.writeFileSync(taskFile, prompt);
  written.push(taskFile);
  return { written };
}

function trustLib() {
  for (const p of [path.join(__dirname, 'hook-trust.cjs'), path.join(__dirname, 'claude-code', 'hook-trust.cjs')]) if (fs.existsSync(p)) return require(p);
  throw new Error('hook-trust.cjs not found');
}

/** The profile loader, only when it matches HEAD (hook-trust.cjs); otherwise null and the hook writes nothing. */
function loadProfile(root) {
  try {
    const r = trustLib().load(root, __dirname, 'profile.cjs');
    return r.ok ? r.module : null;
  } catch {
    return null;
  }
}

if (require.main === module) {
  try {
    const input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
    const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
    const profile = loadProfile(root);
    if (profile) decide(input, profile.load(root).settings, { root });
  } catch {
    // a failure writes nothing and never blocks the prompt
  }
  process.exit(0);
}

module.exports = { decide, safeName, DEFAULT_OPEN_HOURS };
