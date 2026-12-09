'use strict';
// Shared GitHub helpers. Tokens are read per call with `gh auth token --user` and passed only in
// the child's environment: never printed, never stored, and the active account is never switched.
const { execFileSync } = require('child_process');

function run(cmd, args, opts = {}) {
  try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 << 20, ...opts }).trim(); }
  catch (e) { if (opts.throwOnError) throw e; return null; }
}

function parseRemote(url) {
  if (!url) return null;
  let m = url.match(/^https?:\/\/(?:[^@/]+@)?([^/]+)\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
  if (m) return { host: m[1], slug: `${m[2]}/${m[3]}`, transport: 'https' };
  m = url.match(/^(?:ssh:\/\/)?[^@]+@([^:/]+)[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
  if (m) return { host: m[1], slug: `${m[2]}/${m[3]}`, transport: 'ssh' };
  return null;
}

function originOf(dir) { return run('git', ['-C', dir, 'remote', 'get-url', 'origin']); }

function ghAccounts() {
  const out = run('gh', ['auth', 'status', '--json', 'hosts']);
  if (!out) return [];
  try {
    const hosts = JSON.parse(out).hosts || {};
    return Object.entries(hosts).flatMap(([host, list]) =>
      list.filter(a => a.state === 'success').map(a => ({ host, login: a.login, active: !!a.active })));
  } catch { return []; }
}

// Environment for running gh as `login` on `host` for one call. null login = the active account.
function envFor(host = 'github.com', login = null) {
  const env = { ...process.env };
  if (!login) return env;
  const token = run('gh', ['auth', 'token', '--hostname', host, '--user', login]);
  if (!token) throw new Error(`no gh login for ${login} on ${host}; run "gh auth login" for that account`);
  if (host === 'github.com') env.GH_TOKEN = token; else { env.GH_ENTERPRISE_TOKEN = token; env.GH_HOST = host; }
  return env;
}

function gh(args, { host, login, throwOnError = false } = {}) {
  return run('gh', args, { env: envFor(host, login), throwOnError });
}

function canPush(host, login, slug) {
  let out;
  try { out = gh(['api', `repos/${slug}`, '--jq', '.permissions.push'], { host, login }); } catch { return null; }
  return out === 'true';
}

// A project board's status that means "being worked on": In Progress, Doing, Started, WIP...
function startedOption(options) {
  const names = (options || []).map(o => (typeof o === 'string' ? { name: o } : o));
  return names.find(o => /^(in[\s_-]?progress|doing|started|in[\s_-]?development|working|active|wip|in[\s_-]?work)$/i.test(o.name.trim()))
    || names.find(o => /progress/i.test(o.name)) || null;
}

// Priority from labels: p0/critical/urgent/blocker = 0, p1/high = 1, p2/medium/normal = 2, none = 2.5, p3/low = 3.
function priority(labels) {
  let best = null;
  for (const { name } of labels || []) {
    const n = name.toLowerCase().trim();
    const m = n.match(/^(?:priority|prio|p)[\s:/_-]*(\w+)$/) || n.match(/^(critical|urgent|blocker)$/);
    if (!m) continue;
    const v = m[1];
    const rank = /^(0|critical|urgent|blocker|highest)$/.test(v) ? 0 : /^(1|high)$/.test(v) ? 1
      : /^(2|medium|normal|mid)$/.test(v) ? 2 : /^(3|4|low|lowest)$/.test(v) ? 3 : null;
    if (rank !== null && (best === null || rank < best)) best = rank;
  }
  return best === null ? 2.5 : best;
}
module.exports = { startedOption, run, parseRemote, originOf, ghAccounts, envFor, gh, canPush, priority };
