#!/usr/bin/env node
'use strict';
// Estimates the tokens a task used, from Claude Code's session logs for the project folder.
//   node cost.js <project folder> <task>
// Counts every reply in this project's sessions (and their helpers) since the task started:
// task.json "startedAt", else its "chosen" date, else when the task folder was made. Anything
// else run in the same project folder in that time is counted too.
// Prints JSON { since, total, parts, rereadShare, line }; "line" is the sentence for the developer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { projectKey, summarize, sentence } = require('../lib/cost');

const [projectArg, task] = process.argv.slice(2);
if (!projectArg || !task) { console.error('usage: cost.js <project folder> <task>'); process.exit(1); }
const project = path.resolve(projectArg);
try { require('../lib/migrate').migrateFrom(project, { installSchedule: require('../lib/migrate').installSchedule }); } catch { /* check-config reports it */ }
const taskDir = path.join(project, '.velox', 'tasks', task);
if (!fs.existsSync(taskDir)) { console.error(`No task folder ${taskDir}`); process.exit(1); }
let meta = {};
try { meta = JSON.parse(fs.readFileSync(path.join(taskDir, 'task.json'), 'utf8')); } catch {}
let since = Date.parse(meta.startedAt || '') || (meta.chosen ? new Date(`${meta.chosen}T00:00:00`).getTime() : NaN);
if (Number.isNaN(since)) { try { since = fs.statSync(taskDir).birthtimeMs; } catch { since = 0; } }

const root = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const key = projectKey(project);
const firstCwd = file => {
  try {
    const head = fs.readFileSync(file, 'utf8').slice(0, 200000).split('\n');
    for (const l of head) { try { const e = JSON.parse(l); if (e.cwd) return e.cwd; } catch {} }
  } catch {}
  return null;
};
const inProject = cwd => cwd === project || (cwd || '').startsWith(project + path.sep);

const rows = [];
const add = (file, who) => {
  let text;
  try { if (fs.statSync(file).mtimeMs < since) return; text = fs.readFileSync(file, 'utf8'); } catch { return; }
  for (const line of text.split('\n')) if (line.includes('"usage"')) rows.push({ who, line });
};
let dirs = [];
try { dirs = fs.readdirSync(root).filter(d => d === key || d.startsWith(key + '-')); } catch {}
for (const d of dirs) {
  const dir = path.join(root, d);
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.jsonl'))) {
    const file = path.join(dir, f);
    if (d !== key && !inProject(firstCwd(file))) continue;
    add(file, 'main conversation');
    const sub = path.join(dir, f.replace(/\.jsonl$/, ''), 'subagents');
    let subs = [];
    try { subs = fs.readdirSync(sub).filter(x => x.endsWith('.jsonl')); } catch {}
    for (const s of subs) {
      let who = 'other helpers';
      try {
        const m = JSON.parse(fs.readFileSync(path.join(sub, s.replace(/\.jsonl$/, '.meta.json')), 'utf8'));
        if (/^(velox|flux):/.test(m.agentType || '')) who = m.agentType.replace(/^(velox|flux):/, '');
      } catch {}
      add(path.join(sub, s), who);
    }
  }
}
const s = summarize(rows, since);
console.log(JSON.stringify({ since: new Date(since).toISOString(), ...s, line: sentence(s) }, null, 2));
