#!/usr/bin/env node
'use strict';
// Where every task in this project stands, read from its own files (.velox/tasks/*).
//   node status.js [project folder] [--json]
// Groups: waiting for the user, in progress, done. Reads only, except that a project set up when Velox
// was called Flux is first moved to the new names (lib/migrate.js) and the move is reported.
const fs = require('fs');
const path = require('path');
const { findProject, ConfigError } = require('../lib/config');
const { round } = require('../lib/reviews');

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const start = path.resolve(args.find(a => !a.startsWith('--')) || '.');
let found;
try { found = findProject(start); } catch (e) { console.error(e instanceof ConfigError ? e.message : e.stack); process.exit(1); }
if (!found) { console.error(`No velox.json found at or above ${start}. Run /velox:setup in the project folder.`); process.exit(1); }

const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const NEXT = { Study: 'Clarify', Clarify: 'Plan', Plan: 'Implement', Implement: 'Verify', Verify: 'Ship', Ship: 'Report', Report: null };

// Sent back, as the last background check saw it (empty when checks are off).
let sentBack = {}, checkedAt = 0;
try {
  const f = path.join(found.dir, '.velox', 'detect', 'seen.json');
  sentBack = JSON.parse(read(f) || '{}').returned || {}; checkedAt = fs.statSync(f).mtimeMs;
} catch { /* none */ }
// A round finished after that check already answered it.
const answeredSince = (dir, n) => { try { return fs.statSync(path.join(dir, `review-${n}.md`)).mtimeMs > checkedAt; } catch { return false; } };

function taskState(dir, name) {
  const log = read(path.join(dir, 'log.md'));
  const plan = read(path.join(dir, 'plan.md'));
  const decisions = read(path.join(dir, 'decisions.md'));
  const ticket = read(path.join(dir, 'ticket.md'));
  let mode = null;
  try { mode = JSON.parse(read(path.join(dir, 'task.json')) || 'null')?.mode || null; } catch { /* no mode yet */ }
  const entries = [...log.matchAll(/^## (\d{4}-\d{2}-\d{2})(?: (\d{1,2}:\d{2}))? +(\w+)[^\n]*?(?:—|-) *([^\n]*)$/gm)]
    .map(m => ({ date: m[1], time: m[2] || '', stage: m[3], state: m[4].trim() }));
  const last = entries[entries.length - 1] || null;
  const titleLine = (ticket.match(/^# (.+)$/m) || [])[1];
  const prs = [...new Set((log.match(/https:\/\/[^\s)`>]+\/(?:pull|pull-requests|merge_requests)\/\d+/g) || []))];
  const t = {
    task: name, title: titleLine || name, stage: last ? last.stage : 'not started',
    updated: last ? `${last.date}${last.time ? ' ' + last.time : ''}` : (fs.statSync(dir).mtime.toISOString().slice(0, 10)),
    prs, mode, group: 'in progress', next: '',
  };
  const open = decisions.split(/^## Still open\s*$/m)[1];
  const openCount = open ? (open.split(/^## /m)[0].match(/^\s*\d+\./gm) || []).length : 0;
  const planStatus = ((plan.match(/^Status: *(.+)$/m) || [])[1] || '').trim();
  const writer = decisions.split(/^## Waiting for the writer\s*$/m)[1];
  const writerCount = writer ? (writer.split(/^## /m)[0].match(/^\s*\d+\./gm) || []).length : 0;

  // A review round that is not finished puts a complete task back on the table.
  const reviewRound = round(fs.readdirSync(dir), f => read(path.join(dir, f)));
  const inReview = !!reviewRound.status;
  if (inReview && /^waiting/i.test(reviewRound.status)) { t.group = 'waiting'; t.next = `approve the review list (/velox:review ${name})`; }
  else if (!inReview && sentBack[name] && !answeredSince(dir, reviewRound.number - 1)) { t.group = 'waiting'; t.next = `sent back by the reviewer (/velox:review ${name})`; }
  else if (!inReview && /^- Task complete\.?\s*$/m.test(log)) { t.group = 'done'; t.next = prs.length ? `PR: ${prs.join(', ')}` : 'complete'; }
  else if (writerCount && !planStatus) { t.group = 'waiting'; t.next = `waiting for the ticket writer's reply (${writerCount} question${writerCount > 1 ? 's' : ''}): paste it, or say "go on without it" (Clarify)`; }
  else if (openCount && !planStatus) { t.group = 'waiting'; t.next = `answer ${openCount} question${openCount > 1 ? 's' : ''} (Clarify)`; }
  else if (/^waiting/i.test(planStatus)) { t.group = 'waiting'; t.next = 'approve the plan (Plan)'; }
  else if (/^stopped/i.test(planStatus)) { t.group = 'waiting'; t.next = 'plan stopped: decide whether to continue'; }
  else if (last && last.stage === 'Verify' && !/^done/i.test(last.state)) { t.group = 'waiting'; t.next = `checks ${/not verified/i.test(last.state) ? 'not verified' : 'failing'}: fix, or say "ship anyway" (Verify)`; }
  else if (last && /stopped|waiting/i.test(last.state)) { t.group = 'waiting'; t.next = `${last.stage} ${last.state}`; }
  else if (inReview) { t.next = `next: finish review round ${reviewRound.number} (/velox:review ${name})`; }
  else if (last) { t.next = NEXT[last.stage] ? `next: ${NEXT[last.stage]}` : 'next: finish Report'; }
  else { t.next = 'next: Study'; }
  return t;
}

const tasksDir = path.join(found.dir, '.velox', 'tasks');
const names = fs.existsSync(tasksDir) ? fs.readdirSync(tasksDir).filter(n => fs.statSync(path.join(tasksDir, n)).isDirectory()) : [];
const tasks = names.map(n => taskState(path.join(tasksDir, n), n)).sort((a, b) => b.updated.localeCompare(a.updated));
const project = found.config.project.name || path.basename(found.dir);

// Detection: is the project watched, and what did the last check find?
const det = found.config.detection, seenFile = path.join(found.dir, '.velox', 'detect', 'seen.json');
let watching = null;
if (det.options.includes('schedule')) {
  let last = ''; try { last = JSON.parse(fs.readFileSync(seenFile, 'utf8')).lastCheck || ''; } catch { /* never checked */ }
  const ev = read(path.join(found.dir, '.velox', 'detect', 'events.md')).trim().split('\n').filter(l => l.startsWith('- ')).pop() || '';
  watching = `Watching ${found.config.tickets.source} every ${det.schedule.every} min, ${det.schedule.days.join('/')} ${det.schedule.from}-${det.schedule.to}` +
    (last ? `; last check ${last}` : '; no check yet') + (ev ? ` (${ev.replace(/^- \S+ \S+ /, '')})` : '');
}
const moved = found.moved;
if (asJson) { console.log(JSON.stringify({ project, watching, tasks, ...(moved ? { moved: moved.lines } : {}) }, null, 2)); process.exit(0); }
if (moved) console.log(`Velox was called Flux: ${moved.lines.join(' ')}`);
if (!tasks.length) { console.log(`${project}: no tasks yet. Start one with /velox:work.${watching ? '\n' + watching : ''}`); process.exit(0); }
const out = [`${project}: ${tasks.length} task${tasks.length > 1 ? 's' : ''}`];
if (watching) out.push(watching);
for (const [group, label] of [['waiting', 'Waiting for you'], ['in progress', 'In progress'], ['done', 'Done']]) {
  const list = tasks.filter(t => t.group === group);
  if (!list.length) continue;
  out.push('', `${label}:`);
  for (const t of list) out.push(`- ${t.title} [${t.task}${t.mode ? ', ' + t.mode : ''}] — ${t.next} (${t.updated})`);
}
console.log(out.join('\n'));
