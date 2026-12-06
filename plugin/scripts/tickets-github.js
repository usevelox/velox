#!/usr/bin/env node
'use strict';
// GitHub Issues as a Flux ticket source. Runs gh as the account bound in flux.json; never switches
// the active account, never prints a token.
//   node tickets-github.js list [--limit N]            open issues per tickets.filter, best first (JSON)
//   node tickets-github.js get <number|issue URL>      the issue and all comments, as ticket.md text
//   node tickets-github.js comment <number> <file>     post a comment from a file (writeBack: status)
// Options: --project <folder> (default: current directory)
const path = require('path');
const { findConfig, ConfigError } = require('../lib/config');
const { parseRemote, originOf, gh, priority } = require('../lib/github');

function fail(msg) { console.error(msg); process.exit(1); }

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const projectDir = path.resolve(opt('--project') || '.');
const limit = Number(opt('--limit') || 5);
const [cmd, arg1, arg2] = args;

let found;
try { found = findConfig(projectDir); } catch (e) { fail(e instanceof ConfigError ? e.message : e.stack); }
if (!found) fail('No flux.json found. Run /flux:setup first.');
const { config, dir } = found;

// Which repo holds the issues, on which host, read as which account.
function target(override) {
  const repos = config.repos.map(r => ({ ...r, remote: parseRemote(originOf(path.resolve(dir, r.path))) }));
  let slug = override || config.tickets.repo, host = 'github.com';
  if (!slug) {
    const first = repos.find(r => r.remote);
    if (!first) fail('tickets.repo is not set and no repo has a GitHub origin. Set tickets.repo in flux.json (owner/name).');
    slug = first.remote.slug; host = first.remote.host;
  } else {
    const same = repos.find(r => r.remote && r.remote.slug.toLowerCase() === slug.toLowerCase());
    if (same) host = same.remote.host;
  }
  const owner = repos.find(r => r.account && r.remote && r.remote.slug.toLowerCase() === slug.toLowerCase())
    || repos.find(r => r.account && r.remote && r.remote.host === host);
  return { slug, host, login: owner ? owner.account : null };
}

function ghJson(t, ghArgs) {
  let out;
  try { out = gh(ghArgs, { host: t.host, login: t.login, throwOnError: true }); }
  catch (e) { fail(`GitHub refused (${t.slug} as ${t.login || 'the active account'}): ${String(e.stderr || e.message).trim().split('\n')[0]}`); }
  return JSON.parse(out);
}

const PRIO_NAME = { 0: 'critical', 1: 'high', 2: 'medium', 2.5: 'none', 3: 'low' };

if (cmd === 'list') {
  const t = target();
  const f = config.tickets.filter;
  const q = ['issue', 'list', '-R', t.slug, '--state', 'open', '--limit', '200',
    '--json', 'number,title,labels,milestone,createdAt,url,assignees'];
  if (f.assignee) q.push('--assignee', f.assignee);
  for (const l of f.labels) q.push('--label', l);
  const issues = ghJson(t, q).map(i => ({
    number: i.number, title: i.title, url: i.url, createdAt: i.createdAt,
    labels: i.labels.map(l => l.name), priority: priority(i.labels),
    milestone: i.milestone ? i.milestone.title : null, due: i.milestone && i.milestone.dueOn ? i.milestone.dueOn.slice(0, 10) : null,
  }));
  issues.sort((a, b) => a.priority - b.priority
    || (a.due || '9999').localeCompare(b.due || '9999')
    || a.createdAt.localeCompare(b.createdAt));
  console.log(JSON.stringify({
    repo: t.slug, account: t.login || '(active account)', filter: f, total: issues.length,
    order: 'priority label, then milestone due date, then oldest',
    issues: issues.slice(0, limit).map(i => ({ ...i, priority: PRIO_NAME[i.priority] })),
  }, null, 2));
} else if (cmd === 'get') {
  if (!arg1) fail('usage: get <number|issue URL>');
  const m = arg1.match(/github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)/) || arg1.match(/^([\w.-]+\/[\w.-]+)#(\d+)$/);
  const t = target(m ? m[1] : null);
  const number = m ? m[2] : arg1.replace(/^#/, '');
  if (!/^\d+$/.test(number)) fail(`not an issue number: ${arg1}`);
  const i = ghJson(t, ['issue', 'view', number, '-R', t.slug,
    '--json', 'number,title,body,author,createdAt,labels,milestone,assignees,comments,url,state']);
  const lines = [
    `# ${i.number} — ${i.title}`,
    `Source: GitHub issue ${i.url}`,
    `Saved: ${new Date().toISOString().slice(0, 10)}`,
    `State: ${i.state.toLowerCase()} · Labels: ${i.labels.map(l => l.name).join(', ') || 'none'}` +
      ` · Milestone: ${i.milestone ? i.milestone.title + (i.milestone.dueOn ? ' (due ' + i.milestone.dueOn.slice(0, 10) + ')' : '') : 'none'}` +
      ` · Assignees: ${i.assignees.map(a => a.login).join(', ') || 'none'}`,
    '',
    `## Description (${i.author.login}, ${i.createdAt.slice(0, 10)})`,
    '',
    (i.body || '').trim() || '_No description._',
  ];
  for (const c of i.comments) {
    lines.push('', `## Comment (${c.author.login}, ${c.createdAt.slice(0, 10)})`, '', (c.body || '').trim());
  }
  console.log(lines.join('\n'));
} else if (cmd === 'comment') {
  if (!arg1 || !arg2) fail('usage: comment <number> <file>');
  const t = target();
  try { gh(['issue', 'comment', arg1.replace(/^#/, ''), '-R', t.slug, '--body-file', path.resolve(arg2)], { host: t.host, login: t.login, throwOnError: true }); }
  catch (e) { fail(`could not comment on ${t.slug}#${arg1}: ${String(e.stderr || e.message).trim().split('\n')[0]}`); }
  console.log(`Commented on ${t.slug}#${arg1.replace(/^#/, '')} as ${t.login || 'the active account'}.`);
} else {
  fail('usage: tickets-github.js list [--limit N] | get <number|URL> | comment <number> <file>  [--project <folder>]');
}
