#!/usr/bin/env node
'use strict';
// Signs in to the developer's own app, on a local or test server, with a login from the project's
// secrets files. The value is read and typed inside Velox's browser; nothing here prints it.
//   node sign-in.js look <project folder>
//       lists the secrets files that hold a login: field names and address hosts, never values
//   node sign-in.js go <project folder> --at <address> --file <file> [--user <field>] --password <field>
//       the guard asks the developer first; then Velox's browser signs in on the open page
// Prints JSON.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { findProject, ConfigError, DEFAULTS } = require('../lib/config');
const { requestDir, findLogins, checkSignIn, readLogin } = require('../lib/logins');

const [cmd, projectArg, ...rest] = process.argv.slice(2);
const opt = {};
for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, '')] = rest[i + 1];
const done = (o, code = 0) => { console.log(JSON.stringify(o, null, 1)); process.exit(code); };
if (!['look', 'go'].includes(cmd) || !projectArg) { console.error('usage: sign-in.js look|go <project folder> [--at <address> --file <file> --user <field> --password <field>]'); process.exit(1); }

let project = path.resolve(projectArg), secretPaths = DEFAULTS.secrets.paths;
try { const f = findProject(project); if (f) { project = f.dir; secretPaths = f.config.secrets.paths; } }
catch (e) { console.error(e instanceof ConfigError ? e.message : e.stack); process.exit(1); }

if (cmd === 'look') done({ project, logins: findLogins(project, secretPaths) });

const job = { project, address: opt.at, file: opt.file, user: opt.user || null, password: opt.password };
if (!job.address || !job.file || !job.password) done({ ok: false, reason: 'needs --at, --file and --password' }, 1);
const refused = checkSignIn(job);
if (refused) done({ ok: false, reason: refused }, 1);
try { readLogin(job); } catch (e) { done({ ok: false, reason: e instanceof SyntaxError ? `${job.file} is not valid JSON` : e.message }, 1); }
job.host = new URL(job.address).host;
job.expires = Date.now() + 20000;

const dir = requestDir(), id = crypto.randomBytes(8).toString('hex');
const request = path.join(dir, `${id}.request.json`), result = path.join(dir, `${id}.result.json`);
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
fs.writeFileSync(request, JSON.stringify(job), { mode: 0o600 });
const started = Date.now();
(function wait() {
  if (fs.existsSync(result)) {
    let r; try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { return setTimeout(wait, 100); }
    fs.rmSync(result, { force: true });
    return done(r, r.ok ? 0 : 1);
  }
  const waiting = fs.existsSync(request);
  if (waiting && Date.now() > job.expires) {
    fs.rmSync(request, { force: true });
    return done({ ok: false, reason: `no page of ${job.host} is open in Velox's browser; open the sign-in page there first` }, 1);
  }
  if (!waiting && Date.now() - started > 75000) return done({ ok: false, reason: 'Velox\'s browser did not answer' }, 1);
  setTimeout(wait, 250);
})();
