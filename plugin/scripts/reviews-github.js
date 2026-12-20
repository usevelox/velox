#!/usr/bin/env node
'use strict';
// Review comments on the pull requests Velox's tasks opened on GitHub. Uses the account bound to each
// repo; never switches the active account, never prints a token.
//   node reviews-github.js list                      tasks whose open PRs were sent back (JSON)
//   node reviews-github.js read <task> [--own]       the comments still to answer, also saved as review-<n>.json
//                                                    (--own: include notes the developer left on their own PR)
//   node reviews-github.js reply <task> <file> [--ask-again]
//       posts the approved replies: [{ "key": "t:123", "text": "..." }]; an empty text only marks the comment
//       handled. Never posts twice. --ask-again asks the reviewers who sent it back to look again.
// Options: --project <folder> (default: current directory). State: <task folder>/reviews.json
const fs = require('fs');
const path = require('path');
const { findProject, ConfigError } = require('../lib/config');
const { parseRemote, originOf, gh } = require('../lib/github');
const { prLinks, newItems, sentBack, round, replyProblem, conversationText } = require('../lib/reviews');

function fail(msg) { console.error(msg); process.exit(1); }
const args = process.argv.slice(2);
const flag = n => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
const opt = n => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const projectDir = path.resolve(opt('--project') || '.');
const own = flag('--own'), askAgain = flag('--ask-again');
const [cmd, task, file] = args;

let found;
try { found = findProject(projectDir); } catch (e) { fail(e instanceof ConfigError ? e.message : e.stack); }
if (!found) fail('No velox.json found. Run /velox:setup first.');
const { config, dir } = found;
const TASKS = path.join(dir, '.velox', 'tasks');
const readText = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const folder = t => path.join(TASKS, t);
const load = t => ({ handled: [], posted: [], closed: [], ...JSON.parse(readText(path.join(folder(t), 'reviews.json')) || '{}') });
const save = (t, s) => fs.writeFileSync(path.join(folder(t), 'reviews.json'), JSON.stringify(s, null, 2) + '\n');

const repos = config.repos.map(r => ({ ...r, remote: parseRemote(originOf(path.resolve(dir, r.path))) }));
function accountFor(pr) {
  const same = repos.find(r => r.remote && r.remote.slug.toLowerCase() === pr.slug.toLowerCase());
  return { host: pr.host, login: same ? same.account || null : null, repo: same ? same.name || same.path : null };
}
const call = (a, ghArgs) => {
  try { return gh(ghArgs, { host: a.host, login: a.login, throwOnError: true }); }
  catch (e) { throw new Error(String(e.stderr || e.message).trim().split('\n')[0]); }
};
const logins = {};
const me = a => a.login || (logins[a.host] = logins[a.host] || call(a, ['api', 'user', '--jq', '.login']));

const QUERY = `query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){pullRequest(number:$n){
  state isDraft title url headRefName mergeable
  reviews(last:50){nodes{databaseId state body url submittedAt author{login __typename} comments{totalCount}}}
  reviewThreads(last:100){nodes{isResolved isOutdated path line originalLine comments(last:50){nodes{databaseId body url createdAt author{login __typename}}}}}
  comments(last:100){nodes{databaseId body url createdAt author{login __typename}}}}}}`;
function fetchPr(pr) {
  const a = accountFor(pr), [o, r] = pr.slug.split('/');
  const data = JSON.parse(call(a, ['api', 'graphql', '-f', `query=${QUERY}`, '-f', `o=${o}`, '-f', `r=${r}`, '-F', `n=${pr.number}`]));
  const p = data.data.repository.pullRequest;
  if (!p) throw new Error('pull request not found');
  return { ...pr, account: a, data: p };
}

if (cmd === 'list') {
  const returned = [], problems = [];
  let names = []; try { names = fs.readdirSync(TASKS).filter(n => fs.statSync(folder(n)).isDirectory()); } catch { /* no tasks yet */ }
  for (const t of names) {
    let state; try { state = load(t); } catch { problems.push({ task: t, why: 'reviews.json is not valid JSON' }); continue; }
    const items = [], prs = [];
    for (const link of prLinks(readText(path.join(folder(t), 'log.md')))) {
      if (state.closed.includes(link.url)) continue;
      try {
        const pr = fetchPr(link);
        if (pr.data.state !== 'OPEN') { state.closed.push(link.url); save(t, state); continue; }
        const its = newItems(pr.data, { me: me(pr.account), ...state });
        if (its.length) { items.push(...its); prs.push(link.url); }
      } catch (e) { problems.push({ task: t, pr: link.url, why: e.message }); }
    }
    if (!sentBack(items)) continue;
    const people = items.filter(i => !i.bot);
    returned.push({ task: t, title: (readText(path.join(folder(t), 'ticket.md')).match(/^# (.+)$/m) || [])[1] || t, prs,
      comments: people.length, from: [...new Set(people.map(i => i.author))], latest: people[people.length - 1].at });
  }
  returned.sort((a, b) => a.latest.localeCompare(b.latest));
  console.log(JSON.stringify({ returned, problems }, null, 2));
} else if (cmd === 'read' || cmd === 'reply') {
  if (!task || !fs.existsSync(folder(task))) fail(`No task folder ${task || ''} under .velox/tasks.`);
  const links = prLinks(readText(path.join(folder(task), 'log.md')));
  if (!links.length) fail('This task has no GitHub pull request in its log.');
  const state = load(task);
  let prs;
  try { prs = links.map(fetchPr); } catch (e) { fail(`GitHub refused: ${e.message}`); }

  if (cmd === 'read') {
    const r = round(fs.readdirSync(folder(task)), f => readText(path.join(folder(task), f)));
    const result = { task, round: r.number, resuming: r.status, prs: prs.map(p => ({ url: p.url, repo: p.account.repo, title: p.data.title, state: p.data.state.toLowerCase(), branch: p.data.headRefName,
      conflictsWithBase: p.data.mergeable === 'CONFLICTING', items: newItems(p.data, { me: me(p.account), ...state, own }) })) };
    fs.writeFileSync(path.join(folder(task), `review-${r.number}.json`), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify(result, null, 2));
  } else {
    let replies; try { replies = JSON.parse(fs.readFileSync(path.resolve(file || ''), 'utf8')); } catch { fail('usage: reply <task> <JSON file with the approved replies>'); }
    if (!Array.isArray(replies)) fail('the replies file must hold a list');
    const problem = replies.map(replyProblem).find(Boolean); if (problem) fail(problem);
    const at = new Map();
    for (const p of prs) for (const i of newItems(p.data, { me: me(p.account), posted: state.posted, own: true })) at.set(i.key, { p, i });
    const result = { posted: [], handled: [], skipped: [], askedAgain: [], problems: [] };
    for (const { key, text } of replies) {
      if (state.handled.includes(key)) { result.skipped.push({ key, why: 'already answered' }); continue; }
      const hit = at.get(key);
      if (!hit) { result.skipped.push({ key, why: 'resolved, or there is a newer comment in that thread: read again' }); continue; }
      if ((text || '').trim()) {
        const { p, i } = hit, api = `repos/${p.slug}`;
        try {
          const out = JSON.parse(i.kind === 'thread'
            ? call(p.account, ['api', `${api}/pulls/${p.number}/comments/${i.replyTo}/replies`, '-f', `body=${text.trim()}`])
            : call(p.account, ['api', `${api}/issues/${p.number}/comments`, '-f', `body=${conversationText(i, text.trim())}`]));
          state.posted.push(out.id); result.posted.push({ key, url: out.html_url });
        } catch (e) { result.problems.push({ key, why: e.message }); continue; }
      } else result.handled.push(key);
      state.handled.push(key); save(task, state); // after each one, so a failure never posts twice
    }
    if (askAgain && !result.problems.length) for (const p of prs.filter(x => x.data.state === 'OPEN')) {
      const latest = {};
      for (const r of p.data.reviews.nodes) if (r.author && r.author.__typename === 'User' && r.state !== 'PENDING' && r.author.login !== me(p.account)) latest[r.author.login] = r.state;
      for (const login of Object.keys(latest).filter(l => latest[l] !== 'APPROVED')) {
        try { call(p.account, ['api', `repos/${p.slug}/pulls/${p.number}/requested_reviewers`, '-f', `reviewers[]=${login}`]); result.askedAgain.push(login); }
        catch (e) { result.problems.push({ reviewer: login, why: e.message }); }
      }
    }
    console.log(JSON.stringify(result, null, 2));
    if (result.problems.length) process.exit(1);
  }
} else fail('usage: reviews-github.js list | read <task> [--own] | reply <task> <file> [--ask-again] [--project <folder>]');
