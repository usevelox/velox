#!/usr/bin/env node
'use strict';
// Starts and stops the developer's app on this machine for Verify, from app.services in velox.json.
//   node services.js start [project folder] [--only name,name] [--repos repo,repo]
//       Starts what is asked (default: everything) plus what it needs, in order, and waits until each
//       answers at its "ready" address. A service that already answers is used as it is and is never
//       stopped by Velox. Prints JSON: { services: [{ name, state, url, log?, error? }] }.
//   node services.js stop [project folder]     stops only what Velox started, in reverse order
//   node services.js status [project folder]   what answers now, and what Velox started
// State: <project>/.velox/run/state.json; output of each service: <project>/.velox/run/<name>.log
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn, execSync, spawnSync } = require('child_process');
const { findProject: findConfig, ConfigError } = require('../lib/config');
const { startOrder, servicesForRepos, parseReady } = require('../lib/services');

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const only = (opt('--only') || '').split(',').filter(Boolean);
const forRepos = (opt('--repos') || '').split(',').filter(Boolean);
const [cmd, projectArg] = args;
let found;
try { found = findConfig(path.resolve(projectArg || '.')); } catch (e) { console.error(e instanceof ConfigError ? e.message : e.stack); process.exit(1); }
if (!found) { console.error('No velox.json found.'); process.exit(1); }
const { config, dir } = found;
const services = config.app.services || [];
const RUN = path.join(dir, '.velox', 'run');
const STATE = path.join(RUN, 'state.json');
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return { started: [] }; } };
const writeState = s => { fs.mkdirSync(RUN, { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(s, null, 2)); };
const repoDir = s => path.resolve(dir, (config.repos.find(r => r.name === s.repo) || { path: '.' }).path);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isWin = process.platform === 'win32';

function answers(ready) {
  const r = parseReady(ready);
  if (!r) return Promise.resolve(false);
  if (r.kind === 'http') {
    return (async () => {
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3000);
        await fetch(r.url, { redirect: 'manual', signal: ctl.signal }); clearTimeout(t); return true;
      } catch (e) {
        // A local https server with a development certificate still counts as up.
        return /certificate|self.signed|CERT/i.test(String((e.cause && e.cause.code) || e.message));
      }
    })();
  }
  return new Promise(res => {
    const s = net.connect({ host: r.host === 'localhost' ? '127.0.0.1' : r.host, port: r.port });
    const done = ok => { s.destroy(); res(ok); };
    s.setTimeout(2000, () => done(false)); s.on('connect', () => done(true)); s.on('error', () => done(false));
  });
}

const tail = f => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).slice(-15).join('\n'); } catch { return ''; } };
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function start() {
  let wanted = only;
  if (forRepos.length) wanted = [...new Set([...wanted, ...servicesForRepos(services, forRepos)])];
  if (!services.length) { console.log(JSON.stringify({ services: [], note: 'no services in velox.json (app.services)' })); return; }
  let order;
  try { order = startOrder(services, wanted); } catch (e) { console.error(e.message); process.exit(1); }
  const state = readState();
  const out = [];
  for (const s of order) {
    if (await answers(s.ready)) {
      const mine = state.started.some(x => x.name === s.name);
      out.push({ name: s.name, state: mine ? 'running (started by Velox earlier)' : 'already running (yours, left alone)', url: s.ready });
      continue;
    }
    fs.mkdirSync(RUN, { recursive: true });
    const log = path.join(RUN, `${s.name}.log`);
    const cwd = repoDir(s);
    let entry;
    if (s.stop) {
      // A command that sets the service up and returns (e.g. docker compose up -d); stopped with s.stop.
      try { execSync(s.start, { cwd, stdio: ['ignore', fs.openSync(log, 'a'), fs.openSync(log, 'a')], timeout: 5 * 60 * 1000, shell: isWin ? undefined : '/bin/sh' }); }
      catch { out.push({ name: s.name, state: 'failed to start', log, error: tail(log) }); break; }
      entry = { name: s.name, stop: s.stop, cwd };
    } else {
      // A command that keeps running (a dev server): its own process group, so it can be stopped whole.
      const fd = fs.openSync(log, 'a');
      const child = isWin
        ? spawn('cmd.exe', ['/d', '/s', '/c', s.start], { cwd, detached: true, stdio: ['ignore', fd, fd], windowsHide: true })
        : spawn('/bin/sh', ['-c', s.start], { cwd, detached: true, stdio: ['ignore', fd, fd] });
      child.unref();
      entry = { name: s.name, pid: child.pid, cwd };
    }
    state.started = state.started.filter(x => x.name !== s.name).concat({ ...entry, startedAt: new Date().toISOString() });
    writeState(state);
    const until = Date.now() + (s.wait || 180) * 1000;
    let up = false;
    while (Date.now() < until) {
      if (await answers(s.ready)) { up = true; break; }
      if (entry.pid && !alive(entry.pid)) break;
      await sleep(2000);
    }
    if (!up) {
      out.push({ name: s.name, state: entry.pid && !alive(entry.pid) ? 'stopped by itself' : `not answering after ${s.wait || 180}s`, log, error: tail(log) });
      break;
    }
    out.push({ name: s.name, state: 'started by Velox', url: s.ready, log });
  }
  console.log(JSON.stringify({ services: out }, null, 2));
  if (out.some(x => x.error !== undefined)) process.exit(2);
}

async function stop() {
  const state = readState();
  const out = [];
  for (const e of [...state.started].reverse()) {
    try {
      if (e.stop) execSync(e.stop, { cwd: e.cwd, stdio: 'ignore', timeout: 2 * 60 * 1000, shell: isWin ? undefined : '/bin/sh' });
      else if (isWin) spawnSync('taskkill', ['/T', '/F', '/PID', String(e.pid)], { stdio: 'ignore' });
      else {
        try { process.kill(-e.pid, 'SIGTERM'); } catch { /* already gone */ }
        for (let i = 0; i < 10 && alive(e.pid); i++) await sleep(500);
        if (alive(e.pid)) { try { process.kill(-e.pid, 'SIGKILL'); } catch { /* gone */ } }
      }
      out.push({ name: e.name, state: 'stopped' });
    } catch (err) { out.push({ name: e.name, state: 'could not stop', error: String(err.message).split('\n')[0] }); }
  }
  writeState({ started: [] });
  console.log(JSON.stringify({ services: out }, null, 2));
}

async function status() {
  const state = readState();
  const out = [];
  for (const s of services) out.push({ name: s.name, up: await answers(s.ready), startedByVelox: state.started.some(x => x.name === s.name), url: s.ready });
  console.log(JSON.stringify({ services: out }, null, 2));
}

({ start, stop, status }[cmd] || (() => { console.error('usage: services.js start|stop|status [project folder] [--only a,b] [--repos r1,r2]'); process.exit(1); }))();
