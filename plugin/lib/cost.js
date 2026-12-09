'use strict';
// Estimates what a task cost in tokens, from Claude Code's own session logs.
// The logs are not a documented interface, so everything here is best effort: unknown lines are
// skipped, and the result is labelled an estimate.
// Weights turn the kinds of tokens into one comparable number, relative to a fresh input token:
// reading from the prompt cache is about a tenth, writing to it a quarter more, and output about
// five times. Shares are computed on that weighted number.
const WEIGHT = { input: 1, cacheWrite: 1.25, cacheRead: 0.1, output: 5 };

// Claude Code names a project's log folder after its path, with every other character turned into '-'.
const projectKey = dir => String(dir).replace(/[^a-zA-Z0-9]/g, '-');

// One log line → { id, at, usage } for a model reply, or null.
function usageOf(line) {
  let e;
  try { e = JSON.parse(line); } catch { return null; }
  const m = e && e.type === 'assistant' && e.message;
  if (!m || !m.usage || !e.timestamp) return null;
  const u = m.usage;
  return {
    id: m.id || e.uuid,
    at: Date.parse(e.timestamp),
    usage: {
      input: u.input_tokens || 0,
      cacheWrite: u.cache_creation_input_tokens || 0,
      cacheRead: u.cache_read_input_tokens || 0,
      output: u.output_tokens || 0,
    },
  };
}

const empty = () => ({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
const weighted = t => Object.keys(WEIGHT).reduce((s, k) => s + t[k] * WEIGHT[k], 0);

// rows: [{ who, line }]. Counts each reply once, inside [since, until].
function summarize(rows, since, until = Infinity) {
  const seen = new Set();
  const by = new Map();
  const total = empty();
  for (const { who, line } of rows) {
    const r = usageOf(line);
    if (!r || r.at < since || r.at > until) continue;
    const key = `${who}|${r.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const t = by.get(who) || empty();
    for (const k of Object.keys(WEIGHT)) { t[k] += r.usage[k]; total[k] += r.usage[k]; }
    by.set(who, t);
  }
  const all = weighted(total);
  const parts = [...by.entries()]
    .map(([who, t]) => ({ who, ...t, share: all ? Math.round((weighted(t) / all) * 100) : 0 }))
    .sort((a, b) => b.share - a.share);
  const rereadShare = all ? Math.round((total.cacheRead * WEIGHT.cacheRead / all) * 100) : 0;
  return { total, parts, rereadShare };
}

const fmt = n => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

function sentence(s) {
  if (!s.parts.length) return 'No token usage found for this task in Claude Code\'s logs.';
  const t = s.total;
  const parts = s.parts.filter(p => p.share > 0).map(p => `${p.who} ${p.share}%`).join(', ');
  return `Tokens for this task (estimate): ${fmt(t.cacheRead)} re-read from cache, ${fmt(t.input + t.cacheWrite)} new, ` +
    `${fmt(t.output)} written. Cost share: ${parts}. Re-reading the conversation was ${s.rereadShare}% of it.`;
}

module.exports = { WEIGHT, projectKey, usageOf, summarize, sentence };
