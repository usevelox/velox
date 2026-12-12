'use strict';
// Logins the developer keeps in the project's own secrets files, for signing in to their own app on a
// local or test server (scripts/sign-in.js). Values are read only here and in lib/signin-page.js, which
// types them in Velox's browser; they are never printed, logged or written anywhere.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { matcher } = require('./glob');
const { isTestHost, hostOf } = require('./apptest');

// Where the sign-in script leaves a request for Velox's browser. Requests say where a login is, never its value.
const requestDir = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'velox-signin');

const PASSWORD = /pass|pwd/i;
const USER = /user|e-?mail|login|phone|mobile|account/i;
const PLACE = /url|host|link|site|address|domain/i;
const LIVE = /(^|[^a-z])(prod|production|live)([^a-z]|$)/i;
const last = key => key.split(' > ').pop();

// [{ key, value }] from JSON, dotenv, YAML-like or plain "Name: value" text. Headings and parents become
// part of the key ("Staging admin > Email"). Duplicate keys get " #2".
function readEntries(text, file = '') {
  const out = [], seen = {};
  const add = (parts, value) => {
    const k = parts.join(' > ');
    seen[k] = (seen[k] || 0) + 1;
    out.push({ key: seen[k] > 1 ? `${k} #${seen[k]}` : k, value: String(value) });
  };
  if (/\.json$/i.test(file)) {
    const walk = (v, parts) => {
      if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, [...parts, k]);
      else if (v != null && v !== '') add(parts, v);
    };
    walk(JSON.parse(text), []);
    return out;
  }
  let heading = null, stack = [];
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (h && /\.(md|txt)$|(^|\/)[^.]+$/i.test(file)) { heading = h[1].trim(); stack = []; continue; }
    if (!line.trim() || /^\s*(#|\/\/)/.test(line)) continue;
    const m = line.match(/^(\s*(?:[-*]\s+)?)(?:export\s+)?([A-Za-z][\w .\/()-]{0,40}?)\s*[:=]\s*(.*)$/) ||
      line.match(/^(\s*(?:[-*]\s+)?)\*\*([A-Za-z][\w .\/()-]{0,40}?):?\*\*\s*:?\s*(.*)$/);
    if (!m) continue;
    const indent = m[1].length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const value = m[3].trim().replace(/^(["'`])(.*)\1$/, '$2');
    if (!value) { stack.push({ indent, name: m[2] }); continue; }
    add([...(heading ? [heading] : []), ...stack.map(s => s.name), m[2]], value);
  }
  return out;
}

// What may be told about a file: the names of its login fields, and for an address only its host.
function describe(entries) {
  if (!entries.some(e => PASSWORD.test(last(e.key)))) return [];
  return entries.filter(e => [PASSWORD, USER, PLACE].some(r => r.test(last(e.key)))).map(e => {
    const kind = PASSWORD.test(last(e.key)) ? 'password' : PLACE.test(last(e.key)) ? 'address' : 'user';
    return { key: e.key, kind, ...(kind === 'address' && hostOf(e.value) ? { host: new URL(e.value).host } : {}) };
  });
}

// Secrets files in the project that hold a login.
function findLogins(dir, secretPaths) {
  const isSecret = matcher([...secretPaths, '.secrets/**', '**/.secrets/**', '.secret/**']);
  const out = [];
  const walk = (d, depth) => {
    let list = [];
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 6 && !['node_modules', '.git', '.velox', 'dist', 'build', 'bin', 'obj'].includes(e.name)) walk(p, depth + 1); continue; }
      const rel = path.relative(dir, p).replace(/\\/g, '/');
      if (!e.isFile() || !isSecret(rel) || /\.(pem|key|pfx|p12)$/i.test(e.name)) continue;
      try {
        if (fs.statSync(p).size > 200000) continue;
        const fields = describe(readEntries(fs.readFileSync(p, 'utf8'), rel));
        if (fields.length) out.push({ file: rel, fields });
      } catch { out.push({ file: rel, fields: [], problem: 'could not be read as JSON or "name: value" lines' }); }
    }
  };
  walk(dir, 0);
  return out;
}

// May this login be used at this address? Local hosts, or a server whose name marks it as a test one.
// The developer names the server by allowing the sign-in question, which shows it.
function checkSignIn({ project, address, file, user, password }) {
  const host = hostOf(address);
  const gate = isTestHost(address, host ? [host] : []);
  if (!gate.ok) return `${host || address} is not a local or test address, so the developer signs in there`;
  for (const s of [file, user, password]) if (LIVE.test(s || '')) return `"${s}" is marked live or production, so it is not used`;
  let root, real;
  try { root = fs.realpathSync(project); real = fs.realpathSync(path.resolve(project, file)); } catch { return `${file} was not found in the project`; }
  if (!real.startsWith(root + path.sep)) return `${file} is outside the project`;
  return null;
}

// The two values. Throws with the missing field's name, never with a value.
function readLogin({ project, file, user, password }) {
  const entries = readEntries(fs.readFileSync(path.resolve(project, file), 'utf8'), file);
  const get = k => { const e = entries.find(x => x.key === k); if (!e) throw new Error(`"${k}" is not in ${file}`); return e.value; };
  return { user: user ? get(user) : null, password: get(password) };
}

module.exports = { requestDir, readEntries, describe, findLogins, checkSignIn, readLogin };
