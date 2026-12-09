#!/usr/bin/env node
'use strict';
// Loads and validates the velox.json above a directory; prints a human summary. Exit 1 on problems.
const path = require('path');
const fs = require('fs');
const { findProject, ConfigError } = require('../lib/config');
const start = path.resolve(process.argv[2] || '.');
let found;
try { found = findProject(start); } catch (e) { console.error(e instanceof ConfigError ? e.message : e.stack); process.exit(1); }
if (!found) { console.error(`No velox.json found at or above ${start}. Run /velox:setup in the project folder.`); process.exit(1); }
const c = found.config;
const lines = [
  `Velox config: ${found.file}`,
  `Project: ${c.project.name || path.basename(found.dir)}`,
  `Git: mode=${c.git.mode} base=${c.git.base} protected=[${c.git.protected.join(', ')}] branches=${c.git.branchPattern}`,
  `Commit: format="${c.git.commit.format}" aiAttribution=${c.git.commit.aiAttribution} needsApproval=${c.git.commit.needsApproval}`,
  `Pull requests: ${c.git.pr.draft ? 'draft' : 'ready for review'} (auto mode: ${c.modes.autoPrDraft ? 'draft' : 'ready for review'})`,
  `Mode: ${c.modes.default === 'ask' ? 'asked per task' : c.modes.default}   Machine notifications: ${c.notify.machine ? 'on' : 'off'}`,
  `Secrets paths: ${c.secrets.paths.join(', ')}`,
  `Secret refs: ${Object.keys(c.secrets.refs).length ? Object.entries(c.secrets.refs).map(([k, v]) => `${k} -> ${v.env ? 'env:' + v.env : v.file ? 'file:' + v.file : 'keychain:' + v.keychain}`).join(', ') : 'none'}`,
  `App: ${c.app.url ? `${c.app.url}${c.app.repo ? ` (${c.app.repo})` : ''}; test accounts: ${c.app.accounts.length ? c.app.accounts.map(a => `${a.role} from ${a.from}`).join(', ') : 'none'}${c.app.testHosts.length ? '; test servers: ' + c.app.testHosts.join(', ') : ''}` : 'not set (no trying in the browser)'}`,
  `Services Velox may start: ${(c.app.services || []).length ? c.app.services.map(x => `${x.name} (${x.ready}${x.needs && x.needs.length ? ', needs ' + x.needs.join('+') : ''})`).join(', ') : 'none'}`,
  `Tickets: ${c.tickets.source}${c.tickets.source === 'github' ? ` repo=${c.tickets.repo || '(first repo)'} assignee=${c.tickets.filter.assignee}${c.tickets.filter.labels.length ? ' labels=' + c.tickets.filter.labels.join(',') : ''} writeBack=${c.tickets.writeBack}` : c.tickets.source === 'browser' ? ` recipe=${c.tickets.recipe}${fs.existsSync(path.resolve(found.dir, c.tickets.recipe)) ? '' : ' (missing: run /velox:portal teach)'} writeBack=${c.tickets.writeBack}` : ''}   Detection: ${c.detection.options.join(', ')}`,
  'Repos:',
];
const warn = [];
for (const r of c.repos) {
  const abs = path.resolve(found.dir, r.path);
  if (!fs.existsSync(abs)) warn.push(`repo path missing: ${r.path}`);
  const v = r.verbs || {};
  lines.push(`  - ${r.name || r.path} (${r.path})${r.account ? `  account: ${r.account}` : ''}  build: ${v.build || '-'} | test: ${v.test || '-'} | lint: ${v.lint || '-'} | run: ${v.run || '-'}`);
}
if (!c.repos.length) warn.push('no repos configured');
const moved = found.moved;
if (moved) lines.unshift(`Velox was called Flux: ${moved.lines.join(' ')} (Show this line to the developer once.)`);
console.log(lines.join('\n'));
if (warn.length) { console.log('Warnings:\n- ' + warn.join('\n- ')); }
