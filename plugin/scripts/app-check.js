#!/usr/bin/env node
'use strict';
// May Velox sign in to the project's app at this address with a test account, and is the app up?
//   node app-check.js [project folder] [url]   (url defaults to app.url in velox.json)
// Prints JSON: { url, allowed, reason, reachable, status }. Reads no account values.
const path = require('path');
const { findProject: findConfig, ConfigError } = require('../lib/config');
const { isTestHost } = require('../lib/apptest');

const [projectArg, urlArg] = process.argv.slice(2);
let found;
try { found = findConfig(path.resolve(projectArg || '.')); } catch (e) { console.error(e instanceof ConfigError ? e.message : e.stack); process.exit(1); }
if (!found) { console.error('No velox.json found.'); process.exit(1); }
const app = found.config.app;
const url = urlArg || app.url;
if (!url) { console.log(JSON.stringify({ url: null, allowed: false, reason: 'no app address in velox.json (app.url)', reachable: false })); process.exit(0); }
const gate = isTestHost(url, app.testHosts);
(async () => {
  let reachable = false, status = null;
  // Only look at an address Velox may use.
  if (gate.ok) try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
    const res = await fetch(url, { redirect: 'manual', signal: ctl.signal }); clearTimeout(t);
    reachable = true; status = res.status;
  } catch { /* not running */ }
  console.log(JSON.stringify({ url, allowed: gate.ok, reason: gate.reason, reachable, status }));
})();
