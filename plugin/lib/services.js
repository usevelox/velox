'use strict';
// The developer's app as services Velox may start on this machine (database, API, web apps).
// Pure helpers; scripts/services.js runs them.

// Services to start for `wanted` (names), with everything they need, in start order.
// Throws on an unknown name or a cycle.
function startOrder(services, wanted) {
  const byName = new Map(services.map(s => [s.name, s]));
  const out = [], state = new Map();
  const visit = (name, from) => {
    const s = byName.get(name);
    if (!s) throw new Error(`unknown service "${name}"${from ? ` (needed by ${from})` : ''}`);
    if (state.get(name) === 'done') return;
    if (state.get(name) === 'busy') throw new Error(`services need each other in a circle at "${name}"`);
    state.set(name, 'busy');
    for (const n of s.needs || []) visit(n, name);
    state.set(name, 'done');
    out.push(s);
  };
  for (const w of wanted && wanted.length ? wanted : services.map(s => s.name)) visit(w);
  return out;
}

// Services that serve a given repo's changes: those whose repo is in `repos`.
function servicesForRepos(services, repos) {
  return services.filter(s => repos.includes(s.repo)).map(s => s.name);
}

// "http://localhost:5000/health" | "https://..." | "tcp://localhost:5432" | "localhost:5432" -> {kind, host, port, url}
function parseReady(ready) {
  const r = String(ready || '');
  if (/^https?:\/\//i.test(r)) {
    const u = new URL(r);
    return { kind: 'http', host: u.hostname, port: Number(u.port) || (u.protocol === 'https:' ? 443 : 80), url: r };
  }
  const m = r.replace(/^tcp:\/\//i, '').match(/^([^:/]+):(\d+)$/);
  if (m) return { kind: 'tcp', host: m[1], port: Number(m[2]) };
  return null;
}

const LOCAL = h => /^(localhost|127\.0\.0\.1|::1|\[::1\]|0\.0\.0\.0)$/i.test(h) || /\.localhost$/i.test(h);

function validateServices(services, repoNames) {
  const errs = [];
  if (!Array.isArray(services)) return ['app.services must be a list'];
  const names = new Set();
  services.forEach((s, i) => {
    const at = `app.services[${i}]${s && s.name ? ` (${s.name})` : ''}`;
    if (!s || typeof s !== 'object') { errs.push(`${at} must be an object`); return; }
    if (!s.name || !/^[\w.-]+$/.test(s.name)) errs.push(`${at} needs a short name (letters, digits, - _ .)`);
    else if (names.has(s.name)) errs.push(`${at}: the name "${s.name}" is used twice`); else names.add(s.name);
    if (!s.start || typeof s.start !== 'string') errs.push(`${at} needs a start command`);
    if (s.repo != null && !repoNames.includes(s.repo)) errs.push(`${at}: repo "${s.repo}" is not one of the repos`);
    const r = parseReady(s.ready);
    if (!r) errs.push(`${at} needs "ready": the address that answers once it is up (http://localhost:<port> or tcp://localhost:<port>)`);
    else if (!LOCAL(r.host)) errs.push(`${at}: Velox only starts services on this machine; "ready" must be a localhost address`);
    if (s.stop != null && typeof s.stop !== 'string') errs.push(`${at}: stop must be a command`);
    if (s.wait != null && !(Number.isInteger(s.wait) && s.wait >= 5 && s.wait <= 900)) errs.push(`${at}: wait must be seconds between 5 and 900`);
    if (s.needs != null && !Array.isArray(s.needs)) errs.push(`${at}: needs must be a list of service names`);
  });
  if (!errs.length) {
    try { startOrder(services, []); } catch (e) { errs.push(`app.services: ${e.message}`); }
  }
  return errs;
}

module.exports = { startOrder, servicesForRepos, parseReady, validateServices };
