#!/usr/bin/env node
'use strict';
// GitHub Issues as a Velox ticket source. Runs gh as the account bound in velox.json; never switches
// the active account, never prints a token.
//   node tickets-github.js list [--limit N]            open issues per tickets.filter, best first (JSON)
//   node tickets-github.js get <number|issue URL>      the issue and all comments, as ticket.md text
//   node tickets-github.js comment <number> <file>     post a comment from a file (writeBack: status)
//   node tickets-github.js board <number> start        on each project board holding the issue, set its
//                                                      status to the board's "in progress" option (JSON)
//   node tickets-github.js board <number> set <name>   set the board status back to <name> (JSON)
// Options: --project <folder> (default: current directory)
const path = require('path');
const { findProject: findConfig, ConfigError } = require('../lib/config');
const { parseRemote, originOf, gh, priority, startedOption } = require('../lib/github');

function fail(msg) { console.error(msg); process.exit(1); }

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const projectDir = path.resolve(opt('--project') || '.');
const limit = Number(opt('--limit') || 5);
const [cmd, arg1, arg2] = args;

let found;
try { found = findConfig(projectDir); } catch (e) { fail(e instanceof ConfigError ? e.message : e.stack); }
if (!found) fail('No velox.json found. Run /velox:setup first.');
const { config, dir } = found;

// Which repo holds the issues, on which host, read as which account.
function target(override) {
  const repos = config.repos.map(r => ({ ...r, remote: parseRemote(originOf(path.resolve(dir, r.path))) }));
  let slug = override || config.tickets.repo, host = 'github.com';
  if (!slug) {
    const first = repos.find(r => r.remote);
    if (!first) fail('tickets.repo is not set and no repo has a GitHub origin. Set tickets.repo in velox.json (owner/name).');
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
} else if (cmd === 'board') {
  // Project boards (GitHub Projects): read the issue's items and their Status, then set it.
  const number = String(arg1 || '').replace(/^#/, '');
  if (!/^\d+$/.test(number) || !['start', 'set'].includes(arg2) || (arg2 === 'set' && !args[3])) fail('usage: board <number> start | board <number> set "<status name>"');
  const t = target();
  const [owner, name] = t.slug.split('/');
  const q = `query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){issue(number:$n){projectItems(first:10){nodes{
    id project{ id title field(name:"Status"){ ... on ProjectV2SingleSelectField{ id options{ id name } } } }
    fieldValueByName(name:"Status"){ ... on ProjectV2ItemFieldSingleSelectValue{ name } } } } } } }`;
  let data;
  try { data = JSON.parse(gh(['api', 'graphql', '-f', `query=${q}`, '-f', `o=${owner}`, '-f', `r=${name}`, '-F', `n=${number}`], { host: t.host, login: t.login, throwOnError: true })); }
  catch (e) {
    const msg = String(e.stderr || e.message);
    if (/INSUFFICIENT_SCOPES|read:project/.test(msg)) {
      console.log(JSON.stringify({ moved: [], needsPermission: true, account: t.login || '(active account)',
        how: `gh auth refresh -h ${t.host} -s project${t.login ? ' -u ' + t.login : ''}` }));
      process.exit(0);
    }
    fail(`could not read the project boards of ${t.slug}#${number}: ${msg.trim().split('\n')[0]}`);
  }
  const items = (((data.data || {}).repository || {}).issue || {}).projectItems;
  const nodes = items ? items.nodes : [];
  const moved = [], skipped = [];
  for (const it of nodes) {
    const field = it.project.field;
    if (!field || !field.options) { skipped.push({ board: it.project.title, why: 'no Status field' }); continue; }
    const before = it.fieldValueByName ? it.fieldValueByName.name : null;
    const target = arg2 === 'start' ? startedOption(field.options) : field.options.find(o => o.name.toLowerCase() === args[3].toLowerCase());
    if (!target) { skipped.push({ board: it.project.title, why: arg2 === 'start' ? 'no "in progress" status' : `no status named ${args[3]}` }); continue; }
    if (before === target.name) { skipped.push({ board: it.project.title, why: `already ${before}` }); continue; }
    const m = `mutation{updateProjectV2ItemFieldValue(input:{projectId:"${it.project.id}",itemId:"${it.id}",fieldId:"${field.id}",value:{singleSelectOptionId:"${target.id}"}}){projectV2Item{id}}}`;
    try { gh(['api', 'graphql', '-f', `query=${m}`], { host: t.host, login: t.login, throwOnError: true }); }
    catch (e) {
      const msg = String(e.stderr || e.message);
      if (/INSUFFICIENT_SCOPES|scope/.test(msg)) {
        console.log(JSON.stringify({ moved, needsPermission: true, account: t.login || '(active account)', how: `gh auth refresh -h ${t.host} -s project${t.login ? ' -u ' + t.login : ''}` }));
        process.exit(0);
      }
      skipped.push({ board: it.project.title, why: msg.trim().split('\n')[0] }); continue;
    }
    moved.push({ board: it.project.title, from: before, to: target.name });
  }
  console.log(JSON.stringify({ issue: `${t.slug}#${number}`, onBoards: nodes.length, moved, skipped }));
} else {
  fail('usage: tickets-github.js list [--limit N] | get <number|URL> | comment <number> <file> | board <number> start|set <name>  [--project <folder>]');
}
