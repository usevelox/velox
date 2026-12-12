'use strict';
// Logins the developer keeps in the project's own secrets files, for signing in to their own app on a
// local or test server (scripts/sign-in.js). Values are read only here and in lib/signin-page.js, which
// types them in Velox's browser; they are never printed, logged or written anywhere.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { matcher } = require('./glob');
const { isTestHost, hostOf } = require('./apptest');
const { toText, outline, pick } = require('./secret-text');

// Where the sign-in script leaves a request for Velox's browser. Requests say where a login is, never its value.
const requestDir = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'velox-signin');

const PASSWORD = /pass|pwd/i;
const USER = /user|e-?mail|login|phone|mobile|account/i;
const PLACE = /url|host|link|site|address|domain/i;
const LIVE = /(^|[^a-z])(?<!(?:pre|non)[-_ ])(prod|production|live)([^a-z]|$)/i;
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
  const prose = /\.(md|txt|rtf|html?)$|(^|\/)[^.\/]+$/i.test(file);
  const masked = prose ? outline(text) : [];
  // A section's name is shown only when every word of it is a known label word.
  const title = i => (/<(hidden|email|address)/.test(masked[i]) ? `section at line ${i + 1}` : masked[i].replace(/^[\s#*]+|[\s#*:]+$/g, ''));
  let heading = null, stack = [], n = -1, waiting = null;
  for (const raw of text.split(/\r?\n/)) {
    n++;
    // Prose: drop bullets and emphasis, and turn "[text](address)" into the address.
    const line = prose ? raw.replace(/\[[^\]]*\]\((https?:[^)\s]+)\)/g, '$1').replace(/^(\s*)[•▪◦·‣*-]\s+/, '$1') : raw;
    const h = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (h && prose) { heading = title(n); stack = []; waiting = null; continue; }
    if (!line.trim() || /^\s*(#|\/\/)/.test(line)) continue;
    const m = line.match(/^(\s*(?:[-*]\s+)?)(?:export\s+)?([A-Za-z][\w .\/()-]{0,40}?)\s*[:=]\s*(.*)$/) ||
      line.match(/^(\s*(?:[-*]\s+)?)\*\*([A-Za-z][\w .\/()-]{0,40}?):?\*\*\s*:?\s*(.*)$/);
    const place = heading ? [heading] : [];
    // "Admin https://..." and "name@host password" need no labels to be understood.
    const address = prose && line.trim().match(/^([^:]{0,40}?)[\s:–—-]*(https?:\/\/\S+)$/i);
    if (address) {
      const name = /<hidden>/.test(outline(address[1])[0]) ? '' : address[1].replace(/^[\s*]+|[\s*]+$/g, '');
      add([...place, PLACE.test(name) ? name : `${name} address`.trim()], address[2]);
      waiting = null; continue;
    }
    const pair = prose && line.trim().match(/^([^\s@:]+@[^\s@]+\.[a-z]{2,})\s*(?:\s[|\/–—-]\s|[,;|]|\s)\s*(\S+)$/i);
    if (pair) { add([...place, 'Email'], pair[1]); add([...place, 'Password'], pair[2]); waiting = null; continue; }
    if (prose && !m) { // a line without a label: the value of the label above, or a heading
      if (waiting) add([...place, waiting], line.trim());
      else if (masked[n] && !/<email>/.test(masked[n])) heading = title(n);
      waiting = null;
      continue;
    }
    if (!m) continue;
    const indent = m[1].length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const value = m[3].trim().replace(/^(["'`])(.*)\1$/, '$2');
    waiting = null;
    if (!value && prose) { if ([PASSWORD, USER, PLACE].some(r => r.test(m[2]))) waiting = m[2]; else heading = title(n); continue; }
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

const numbered = text => outline(text).map((l, i) => (l ? `${i + 1}: ${l}` : '')).filter(Boolean).slice(0, 120);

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
        const text = toText(fs.readFileSync(p), rel);
        let fields = [];
        try { fields = describe(readEntries(text, rel)); } catch { /* not valid JSON: show the outline */ }
        const complete = fields.some(f => f.kind === 'password') && fields.some(f => f.kind === 'user');
        // Free text: also its outline with every value masked, so a login can be pointed at by line and word.
        const free = /\.(md|txt|rtf|html?)$|(^|\/)[^.\/]+$/i.test(rel);
        if (fields.length || free) out.push({ file: rel, fields, ...(free || !complete ? { outline: numbered(text) } : {}) });
      } catch (e) { out.push({ file: rel, fields: [], problem: e.message.slice(0, 120) }); }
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

// A "line N" reference carries no section name, so look at its own line and the first line of its block.
function liveSection(text, ref) {
  const lines = text.split(/\r?\n/), i = Number(ref.match(/\d+/)[0]) - 1;
  let top = i; while (top > 0 && lines[top - 1].trim()) top--;
  return /(^|[^a-z])(?<!(?:pre|non)[-_ ])(prod|production)([^a-z]|$)/i.test(`${outline(lines[top])} ${outline(lines[i])}`);
}

// The two values. Throws with the missing field's name, never with a value.
function readLogin({ project, file, user, password }) {
  const text = toText(fs.readFileSync(path.resolve(project, file)), file);
  let entries = null;
  const get = k => {
    const at = pick(text, k);
    if (at && liveSection(text, k)) throw new Error(`"${k}" in ${file} is in a section marked live or production, so it is not used`);
    if (at) return at;
    if (at === null) throw new Error(`there is nothing at "${k}" in ${file}`);
    entries = entries || readEntries(text, file);
    const e = entries.find(x => x.key === k); if (!e) throw new Error(`"${k}" is not in ${file}`); return e.value; };
  return { user: user ? get(user) : null, password: get(password) };
}

module.exports = { requestDir, readEntries, describe, findLogins, checkSignIn, readLogin };
