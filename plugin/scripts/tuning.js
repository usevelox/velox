#!/usr/bin/env node
'use strict';
// Effort for Velox's helpers, learned per project (<project>/.velox/tuning.json).
//   node tuning.js get <project folder> <helper> [--large]
//       prints the effort to start with (one level higher with --large, for a large plan)
//   node tuning.js raise <level>          prints the next level up
//   node tuning.js record <project folder> <helper> <task> <start effort> <final effort>
//       records a run; prints JSON { start, changed, reason } (reason says why the start moved)
const fs = require('fs');
const path = require('path');
const { raise, startFor, record } = require('../lib/tuning');

const [cmd, ...a] = process.argv.slice(2);
const { migrateFrom, installSchedule } = require('../lib/migrate');
// A project set up when Velox was called Flux is moved first, so this never starts a second .velox/.
const file = p => { try { migrateFrom(path.resolve(p), { installSchedule }); } catch { /* check-config reports it */ } return path.join(path.resolve(p), '.velox', 'tuning.json'); };
const load = p => { try { return JSON.parse(fs.readFileSync(file(p), 'utf8')); } catch { return {}; } };
try {
  if (cmd === 'get') {
    const [p, helper] = a;
    const s = startFor(load(p), helper);
    console.log(a.includes('--large') ? raise(s) : s);
  } else if (cmd === 'raise') {
    console.log(raise(a[0]));
  } else if (cmd === 'record') {
    const [p, helper, task, start, final] = a;
    if (!final) throw new Error('usage: record <project folder> <helper> <task> <start effort> <final effort>');
    const r = record(load(p), helper, { task, start, final });
    fs.mkdirSync(path.dirname(file(p)), { recursive: true });
    fs.writeFileSync(file(p), JSON.stringify(r.state, null, 2) + '\n');
    console.log(JSON.stringify({ start: r.start, changed: r.changed, reason: r.reason }));
  } else {
    console.error('usage: tuning.js get|raise|record ... (see the top of this file)');
    process.exit(1);
  }
} catch (e) { console.error(e.message); process.exit(1); }
