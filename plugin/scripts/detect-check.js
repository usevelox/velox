#!/usr/bin/env node
'use strict';
// One detection check for a project: looks for new tickets at the configured source and notifies
// the developer. Never starts work and never changes the ticket system.
//   node detect-check.js <project folder> [--force] (--force: ignore working hours)
// State lives in <project>/.velox/detect/: seen.json (ids already reported), events.md (a readable
// log of every check), lock (prevents overlapping runs).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { findProject: findConfig, ConfigError } = require('../lib/config');
const { inHours, newTickets } = require('../lib/detect');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const force = args.includes('--force');
const projectArg = args.find(a => !a.startsWith('--'));
let found;
try { found = findConfig(path.resolve(projectArg || '.')); } catch (e) { console.error(e instanceof ConfigError ? e.message : e.stack); process.exit(1); }
if (!found) { console.error('No velox.json found.'); process.exit(1); }
const { config, dir } = found;
const DD = path.join(dir, '.velox', 'detect');
fs.mkdirSync(DD, { recursive: true });

const stamp = () => { const d = new Date(); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
function event(line) {
  const f = path.join(DD, 'events.md');
  if (!fs.existsSync(f)) fs.writeFileSync(f, '# Detection log\n\n');
  fs.appendFileSync(f, `- ${stamp()} ${line}\n`);
}
function notify(title, msg) {
  try { execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'notify.js'), title, msg, dir], { stdio: 'ignore', timeout: 15000 }); } catch { /* never fatal */ }
}
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

if (!force && !inHours(config.detection.schedule)) process.exit(0);
if (!force && !config.detection.options.includes('schedule')) process.exit(0);

// One check at a time; a lock older than 20 minutes is stale.
const lock = path.join(DD, 'lock');
try {
  const st = fs.statSync(lock);
  if (Date.now() - st.mtimeMs < 20 * 60 * 1000) process.exit(0);
} catch { /* no lock */ }
fs.writeFileSync(lock, String(process.pid));
const done = code => { try { fs.unlinkSync(lock); } catch { /* gone */ } process.exit(code); };

const state = readJson(path.join(DD, 'seen.json'), null);
const firstRun = state === null;
const seen = state || { ids: [], lastSignedOutNotice: '' };
const taskFolders = (() => { try { return fs.readdirSync(path.join(dir, '.velox', 'tasks')); } catch { return []; } })();

function claudeBin() {
  if (process.env.VELOX_CLAUDE_BIN) return process.env.VELOX_CLAUDE_BIN;
  for (const p of [path.join(require('os').homedir(), '.local', 'bin', 'claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude']) if (fs.existsSync(p)) return p;
  return 'claude';
}
// Is this plugin folder the installed one? If not (a development copy), pass it with --plugin-dir.
function pluginDirArgs() {
  const list = readJson(path.join(require('os').homedir(), '.claude', 'plugins', 'installed_plugins.json'), {});
  const plugins = list.plugins || list;
  const installed = Object.entries(plugins).filter(([k]) => k.startsWith('velox@')).flatMap(([, v]) => v.map(x => path.resolve(x.installPath)));
  return installed.includes(ROOT) ? [] : ['--plugin-dir', ROOT];
}

// Velox's data folder (where its browser profile lives): ~/.claude/plugins/data/<plugin>-<marketplace>
// for an installed Velox, or <plugin>-inline for a development copy.
function pluginDataDir() {
  const base = path.join(require('os').homedir(), '.claude', 'plugins', 'data');
  const list = readJson(path.join(require('os').homedir(), '.claude', 'plugins', 'installed_plugins.json'), {});
  const plugins = list.plugins || list;
  for (const [k, v] of Object.entries(plugins)) {
    if (k.startsWith('velox@') && v.some(x => path.resolve(x.installPath) === ROOT)) return path.join(base, k.replace('@', '-'));
  }
  return path.join(base, 'velox-inline');
}

let tickets = [];
const source = config.tickets.source;
try {
  if (source === 'github') {
    const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'tickets-github.js'), 'list', '--limit', '100', '--project', dir],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
    tickets = JSON.parse(out).issues.map(i => ({ id: i.number, title: i.title, label: `#${i.number}`, start: `/velox:work #${i.number}` }));
  } else if (source === 'browser') {
    const outFile = path.join(DD, 'portal-list.json');
    try { fs.unlinkSync(outFile); } catch { /* fresh */ }
    const prompt = `/velox:portal list — Do not change anything in the portal. Write the result as JSON to ${outFile}: ` +
      '{"signedOut": false, "tickets": [{"id": "...", "title": "...", "status": "...", "notStarted": true, "priority": "...", "due": "...", "address": "..."}]} ' +
      'with notStarted true only for tickets in a not-started status of the recipe. If the portal shows a sign-in page, write {"signedOut": true, "tickets": []} and stop.';
    // The prompt goes first: options such as --allowedTools and --mcp-config take several values.
    const cargs = ['-p', prompt, ...pluginDirArgs(), '--model', config.detection.schedule.model || 'haiku',
      '--max-turns', '40', '--allowedTools', 'mcp__playwright', 'Read', 'Write', 'Glob', 'Bash(node:*)'];
    // A hidden browser on the same Velox profile as the interactive one, so the sign-in is shared.
    const mcp = process.env.VELOX_DETECT_MCP_CONFIG || JSON.stringify({ mcpServers: { playwright: { command: 'npx',
      args: ['-y', '@playwright/mcp@0.0.86', '--browser', 'chrome', '--headless', '--user-data-dir', path.join(pluginDataDir(), 'browser')] } } });
    cargs.push('--strict-mcp-config', '--mcp-config', mcp);
    execFileSync(claudeBin(), cargs, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'], timeout: 6 * 60 * 1000 });
    const res = readJson(outFile, null);
    if (!res) throw new Error('the portal check wrote no result');
    if (res.signedOut) {
      event('Portal: signed out. Waiting for the developer to sign in.');
      const today = stamp().slice(0, 10);
      if (seen.lastSignedOutNotice !== today) { notify('Velox', 'Please sign in to the portal so Velox can check for new tickets'); seen.lastSignedOutNotice = today; }
      fs.writeFileSync(path.join(DD, 'seen.json'), JSON.stringify(seen, null, 2));
      done(0);
    }
    tickets = res.tickets.filter(t => t.notStarted).map(t => ({ id: t.id, title: t.title, label: t.id, start: `/velox:work ${t.id}` }));
  } else {
    event('No automatic source (tickets.source is manual); nothing to check.');
    done(0);
  }
} catch (e) {
  const err = e && e.stderr && String(e.stderr).trim();
  const why = (err || (e && e.code === 'ETIMEDOUT' ? 'the check took longer than 6 minutes' : String((e && e.message) || e).split('\n')[0].replace(/^Command failed: .*/, 'the check exited with an error'))).split('\n')[0].slice(0, 200);
  event(`Check failed: ${why}`);
  if (seen.lastError !== why) notify('Velox', `Ticket check failed: ${why.slice(0, 120)}`);
  seen.lastError = why;
  fs.writeFileSync(path.join(DD, 'seen.json'), JSON.stringify(seen, null, 2));
  done(1);
}
delete seen.lastError;

const fresh = newTickets(tickets, seen.ids, taskFolders);
seen.ids = [...new Set([...seen.ids.map(String), ...tickets.map(t => String(t.id))])];
seen.lastCheck = stamp();
fs.writeFileSync(path.join(DD, 'seen.json'), JSON.stringify(seen, null, 2));

if (firstRun) {
  event(`Watching started. ${tickets.length} open ticket(s) already there: ${tickets.map(t => t.label).join(', ') || 'none'}.`);
  notify('Velox', `Watching for new tickets. ${tickets.length} already open. Start one with /velox:work.`);
} else if (fresh.length) {
  event(`New: ${fresh.map(t => `${t.label} ${t.title}`).join('; ')}`);
  for (const t of fresh.slice(0, 3)) notify(`New ticket ${t.label}`, `${t.title} — start it with ${t.start}`);
  if (fresh.length > 3) notify('Velox', `${fresh.length - 3} more new tickets. Run /velox:status or /velox:work.`);
} else {
  event('No new tickets.');
}
console.log(JSON.stringify({ source, checked: tickets.length, new: firstRun ? [] : fresh.map(t => t.label), firstRun }));
done(0);
