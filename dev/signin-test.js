'use strict';
// Real-browser check of the sign-in with a secrets-file login: node dev/signin-test.js (from the repository root).
// A throwaway sign-in site on localhost, invented values, the pinned browser server, headless Chrome.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawn } = require('child_process');
const assert = require('assert');
const PLUGIN = path.join(__dirname, '..', 'plugin');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'velox-signin-')));
const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(tmp, 'claude') };
const PW = 'inv3nted "pa&ss/word';
fs.mkdirSync(path.join(tmp, 'app/.secrets'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'app/.secrets/logins.md'), `# Staging admin\n- Email: admin@example.test\n- Password: ${PW}\n\n# Old admin\nEmail: admin@example.test\nPassword: nope-nope\n`);

fs.writeFileSync(path.join(tmp, 'app/.secrets/odd.rtf'), `{\\rtf1\\ansi{\\fonttbl\\f0 Arial;}\\f0\\b Agent console / Admin\\b0\\par\nadmin@example.test / ${PW}\\par}`);

const form = (two, step) => `<form method="post" action="${two ? `/two${step === 2 ? '?p=1' : ''}` : '/login'}">${step === 2 ? '' : '<input name="email" type="email">'}${two && step !== 2 ? '' : '<input name="password" type="password">'}<button>Go</button></form>`;
const site = http.createServer((q, r) => {
  let b = ''; q.on('data', d => { b += d; }); q.on('end', () => {
    const v = new URLSearchParams(b); r.setHeader('content-type', 'text/html; charset=utf-8');
    if (q.method === 'POST' && q.url === '/two') return r.end(form(true, 2));
    if (q.method === 'POST') return setTimeout(() => r.end(v.get('password') === PW ? `<h1>Dashboard</h1><p>echo ${PW.replace('&', '&amp;')}</p>`  : form(false)), 700);
    r.end(q.url === '/two' ? form(true, 1) : form(false));
  });
}).listen(0, '127.0.0.1', async () => {
  const at = `http://127.0.0.1:${site.address().port}`;
  const mcp = spawn('npx', ['-y', '@playwright/mcp@0.0.86', '--browser', 'chrome', '--headless', '--user-data-dir', path.join(tmp, 'profile'),
    '--init-page', path.join(PLUGIN, 'lib/signin-page.js')], { env, cwd: tmp, stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = '', id = 0, all = ''; const wait = {};
  mcp.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); all += l; try { const m = JSON.parse(l); if (wait[m.id]) wait[m.id](m); } catch { /* not JSON */ } } });
  const rpc = (method, params) => new Promise(res => { const n = ++id; wait[n] = res; mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); });
  const tool = async (name, args = {}) => { const m = await rpc('tools/call', { name, arguments: args }); return JSON.stringify(m.result || m.error); };
  const cli = (...a) => new Promise(res => { let o = ''; const p = spawn('node', [path.join(PLUGIN, 'scripts/sign-in.js'), ...a], { env }); p.stdout.on('data', d => { o += d; }); p.stderr.on('data', d => { o += d; }); p.on('close', () => { all += o; res(JSON.parse(o)); }); });
  const go = (name, where = at, file = '.secrets/logins.md') => cli('go', path.join(tmp, 'app'), '--at', where, '--file', file, '--user', `${name} > Email`, '--password', `${name} > Password`);
  let code = 0;
  try {
    await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const found = await cli('look', path.join(tmp, 'app'));
    assert.deepEqual(found.logins.find(l => /md$/.test(l.file)).fields.map(f => f.key), ['Staging admin > Email', 'Staging admin > Password', 'Old admin > Email', 'Old admin > Password']);
    console.log('ok  look lists field names only');
    await tool('browser_navigate', { url: `${at}/login` });
    let r = await go('Old admin'); assert.equal(r.ok, false); assert.match(r.reason, /did not accept/); console.log('ok  wrong login:', r.reason);
    r = await go('Staging admin'); assert.equal(r.ok, true, JSON.stringify(r)); console.log('ok  signed in, one page');
    const snap = await tool('browser_snapshot'); assert.match(snap, /Dashboard/); assert.match(snap, /password hidden/); console.log('ok  a page that echoes the password shows it hidden');
    await tool('browser_network_requests', { static: true }); let net = ''; for (let i = 1; i < 12; i++) net += await tool('browser_network_request', { index: i, part: 'request-body' });
    assert.match(net, /password hidden/); console.log('ok  the recorded sign-in request shows the password hidden');
    await tool('browser_evaluate', { function: '() => document.body.innerText' });
    await tool('browser_navigate', { url: `${at}/two` });
    r = await go('Staging admin'); assert.equal(r.ok, true, JSON.stringify(r)); console.log('ok  signed in, name first then password');
    await tool('browser_navigate', { url: `${at}/login` });
    r = await cli('go', path.join(tmp, 'app'), '--at', at, '--file', '.secrets/odd.rtf', '--user', 'line 2 word 1', '--password', 'line 2 words 3-4');
    assert.equal(r.ok, true, JSON.stringify(r)); console.log('ok  signed in from a rich-text file, pointing at a line and words');
    r = await go('Staging admin', 'https://app.example.com/login'); assert.equal(r.ok, false); console.log('ok  live address refused:', r.reason);
    for (const f of [PW, JSON.stringify(PW).slice(1, -1), JSON.stringify(JSON.stringify(PW)).slice(3, -3), encodeURIComponent(PW), 'nope-nope', new URLSearchParams({ v: PW }).toString().slice(2)])
      assert.ok(!all.includes(f), 'a password appeared in some output');
    const left = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'profile' && e.name !== '.secrets') walk(p); } else if (fs.readFileSync(p, 'utf8').includes('inv3nted')) left.push(p); } })(tmp);
    assert.deepEqual(left, []); console.log('ok  no password in any tool answer, script output or saved file');
    r = await go('Staging admin', 'http://localhost:1/x'); assert.match(r.reason, /no page of localhost:1/); console.log('ok  no open page:', r.reason);
  } catch (e) { code = 1; console.error('FAILED', e.message); }
  await tool('browser_close').catch(() => {}); mcp.kill(); site.close(); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(code);
});
