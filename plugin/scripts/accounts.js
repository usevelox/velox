#!/usr/bin/env node
'use strict';
// Which logged-in GitHub account can push to each repo? Read-only: never switches the active
// account and never prints a token. Usage:
//   node accounts.js [project folder]        repos from flux.json
//   node accounts.js --repo <path> [...]     ad hoc repos, no flux.json needed
// Prints JSON: { accounts: [{host, login, active}], repos: [{name, path, remote, host, slug,
//   transport, bound, access: [{login, push}], verdict, suggest}] }
const { execFileSync } = require('child_process');
const path = require('path');
const { findConfig, ConfigError } = require('../lib/config');

function run(cmd, args, opts = {}) {
  try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim(); }
  catch (e) { return null; }
}

function parseRemote(url) {
  if (!url) return null;
  let m = url.match(/^https?:\/\/(?:[^@/]+@)?([^/]+)\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
  if (m) return { host: m[1], slug: `${m[2]}/${m[3]}`, transport: 'https' };
  m = url.match(/^(?:ssh:\/\/)?[^@]+@([^:/]+)[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
  if (m) return { host: m[1], slug: `${m[2]}/${m[3]}`, transport: 'ssh' };
  return null;
}

function ghAccounts() {
  const out = run('gh', ['auth', 'status', '--json', 'hosts']);
  if (!out) return [];
  try {
    const hosts = JSON.parse(out).hosts || {};
    return Object.entries(hosts).flatMap(([host, list]) =>
      list.filter(a => a.state === 'success').map(a => ({ host, login: a.login, active: !!a.active })));
  } catch { return []; }
}

function canPush(host, login, slug) {
  const token = run('gh', ['auth', 'token', '--hostname', host, '--user', login]);
  if (!token) return null;
  const env = { ...process.env };
  if (host === 'github.com') env.GH_TOKEN = token; else { env.GH_ENTERPRISE_TOKEN = token; env.GH_HOST = host; }
  const out = run('gh', ['api', `repos/${slug}`, '--jq', '.permissions.push'], { env });
  if (out === 'true') return true;
  if (out === 'false') return false;
  return false; // 404 / no access looks the same to the caller
}

const argv = process.argv.slice(2);
let repos = [];
if (argv[0] === '--repo') {
  repos = argv.slice(1).map(p => ({ name: path.basename(path.resolve(p)), abs: path.resolve(p), bound: null }));
} else {
  let found;
  try { found = findConfig(path.resolve(argv[0] || '.')); }
  catch (e) { console.error(e instanceof ConfigError ? e.message : e.stack); process.exit(1); }
  if (!found) { console.error('No flux.json found. Run /flux:setup, or pass --repo <path>.'); process.exit(1); }
  repos = found.config.repos.map(r => ({ name: r.name || r.path, abs: path.resolve(found.dir, r.path), bound: r.account || null }));
}

const accounts = ghAccounts();
const result = { accounts, repos: [] };
for (const r of repos) {
  const remote = run('git', ['-C', r.abs, 'remote', 'get-url', 'origin']);
  const p = parseRemote(remote);
  const entry = { name: r.name, path: r.abs, remote: remote ? remote.replace(/\/\/[^@/]+@/, '//') : null,
    host: p && p.host, slug: p && p.slug, transport: p && p.transport, bound: r.bound, access: [], verdict: '', suggest: null };
  const onHost = p ? accounts.filter(a => a.host === p.host) : [];
  if (!remote) entry.verdict = 'no origin remote';
  else if (!p) entry.verdict = 'remote is not a hosted repository (local path or unknown form)';
  else if (!onHost.length) entry.verdict = `no gh login for ${p.host}: not a GitHub host, or not logged in`;
  else {
    entry.access = onHost.map(a => ({ login: a.login, push: canPush(p.host, a.login, p.slug) }));
    const pushers = entry.access.filter(a => a.push).map(a => a.login);
    if (r.bound && pushers.includes(r.bound)) { entry.verdict = 'bound account can push'; entry.suggest = r.bound; }
    else if (r.bound) entry.verdict = `bound account "${r.bound}" cannot push here any more`;
    else if (pushers.length === 1) { entry.verdict = 'exactly one account can push'; entry.suggest = pushers[0]; }
    else if (pushers.length > 1) entry.verdict = 'several accounts can push: ask the user once';
    else entry.verdict = 'no logged-in account can push to this repository';
  }
  result.repos.push(entry);
}
console.log(JSON.stringify(result, null, 2));
