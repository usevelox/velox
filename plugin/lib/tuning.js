'use strict';
// How hard each Velox helper thinks (its effort), learned per project.
// Each helper starts at its default effort. When a stage had to raise it (a failed fix, a page it
// could not read), the run is recorded; if two of the last three runs needed more, the helper
// starts one level higher in this project. Five runs in a row that never needed more bring it
// back down one level, never below its default.
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
const DEFAULT_EFFORT = { reader: 'medium', builder: 'medium', runner: 'low', browser: 'low', writer: 'low' };
const CEILING = 'xhigh'; // a learned start never goes above this; max is only reached by raising
const KEEP = 10;

const idx = l => { const i = LEVELS.indexOf(l); if (i < 0) throw new Error(`unknown effort "${l}" (use ${LEVELS.join(', ')})`); return i; };
const raise = (level, steps = 1) => LEVELS[Math.min(LEVELS.length - 1, idx(level) + steps)];

function startFor(state, helper) {
  if (!DEFAULT_EFFORT[helper]) throw new Error(`unknown helper "${helper}" (use ${Object.keys(DEFAULT_EFFORT).join(', ')})`);
  const h = state && state.helpers && state.helpers[helper];
  return (h && h.start) || DEFAULT_EFFORT[helper];
}

// Returns { state, start, changed, reason }. Does not mutate the given state.
function record(state, helper, run) {
  const start0 = startFor(state, helper);
  idx(run.start); idx(run.final);
  const next = JSON.parse(JSON.stringify(state || {}));
  next.helpers = next.helpers || {};
  const h = next.helpers[helper] = next.helpers[helper] || { start: start0, runs: [] };
  h.start = h.start || start0;
  h.runs.push({ task: run.task, start: run.start, final: run.final, at: run.at || new Date().toISOString().slice(0, 10) });
  h.runs = h.runs.slice(-KEEP);
  const raised = r => idx(r.final) > idx(r.start);
  const last3 = h.runs.slice(-3);
  const last5 = h.runs.slice(-5);
  let reason = null;
  if (last3.length === 3 && last3.filter(raised).length >= 2 && idx(h.start) < idx(CEILING)) {
    h.start = raise(h.start);
    reason = `needed more effort in ${last3.filter(raised).length} of the last 3 tasks`;
    h.runs = []; // judge the new level on fresh runs
  } else if (last5.length === 5 && !last5.some(raised) && idx(h.start) > idx(DEFAULT_EFFORT[helper])) {
    h.start = LEVELS[idx(h.start) - 1];
    reason = 'the last 5 tasks never needed more effort';
    h.runs = [];
  }
  return { state: next, start: h.start, changed: h.start !== start0, reason };
}

module.exports = { LEVELS, DEFAULT_EFFORT, CEILING, raise, startFor, record };
