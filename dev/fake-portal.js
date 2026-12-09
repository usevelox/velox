#!/usr/bin/env node
'use strict';
// A fake ticket portal with no API, for testing Velox's browser ticket source.
//   node dev/fake-portal.js [port] [--signed-out]
// Pages: / (sign-in or redirect), /my-tasks, /tasks/<id> (status dropdown, comment box), /audit (JSON of changes),
// /admin/add?title=...&text=... (test helper: a new ticket assigned to the developer).
const http = require('http');
const port = Number(process.argv[2]) || 4791;
let signedIn = !process.argv.includes('--signed-out');
const ME = 'Demo Developer';
const STATUSES = ['New', 'In Progress', 'Under Review', 'Approved', 'Done'];
const tickets = [
  { id: 'T-101', title: 'Add a clear command that removes finished todos', status: 'New', priority: 'High', due: '2026-12-12', assignee: ME, by: 'Team Lead',
    description: 'Users want to tidy their list. Add a "clear" command to the CLI that removes every todo marked done. The list should keep the remaining todos with their ids unchanged.',
    comments: [{ by: 'Team Lead', on: '2026-12-06', text: 'Please also print how many todos were cleared, e.g. "Cleared 2 todos".' }],
    attachments: [{ name: 'expected-output.png', shows: 'Terminal showing: todo add a add b done 1 clear list → "Cleared 1 todo" then "[ ] 2. b"' }] },
  { id: 'T-102', title: 'Allow editing a todo title', status: 'New', priority: 'Medium', due: '2026-12-20', assignee: ME, by: 'Team Lead',
    description: 'Add an "edit <id> <title>" command.', comments: [], attachments: [] },
  { id: 'T-098', title: 'Sort todos by creation time', status: 'Under Review', priority: 'Low', due: '', assignee: ME, by: 'Team Lead',
    description: 'Already submitted.', comments: [], attachments: [] },
  { id: 'T-090', title: 'Export todos to CSV', status: 'New', priority: 'High', due: '2026-12-10', assignee: 'Someone Else', by: 'Team Lead',
    description: 'Not yours.', comments: [], attachments: [] },
];
const audit = [];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)} · Tasks Portal</title>
<style>body{font-family:sans-serif;margin:24px}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:6px 10px}nav a{margin-right:12px}</style></head>
<body><nav><a href="/my-tasks">My tasks</a><a href="/all">All tasks</a><span style="float:right">${signedIn ? 'Signed in as ' + ME : ''}</span></nav><h1>${esc(title)}</h1>${body}</body></html>`;
const form = req => new Promise(r => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => r(Object.fromEntries(new URLSearchParams(b)))); });

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const send = (code, html, type = 'text/html') => { res.writeHead(code, { 'Content-Type': type }); res.end(html); };
  if (url.pathname === '/admin/add') { // test helper: a new ticket assigned to the developer
    const n = 100 + tickets.length + 1, id = `T-${n}`;
    tickets.unshift({ id, title: url.searchParams.get('title') || 'New task', status: 'New', priority: 'Medium', due: '', assignee: ME, by: 'Team Lead', description: url.searchParams.get('text') || '', comments: [], attachments: [] });
    return send(200, JSON.stringify({ added: id }), 'application/json');
  }
  if (url.pathname === '/audit') return send(200, JSON.stringify({ tickets: tickets.map(t => ({ id: t.id, status: t.status, comments: t.comments.length })), audit }, null, 2), 'application/json');
  if (!signedIn && url.pathname !== '/signin') return send(200, page('Sign in', '<form method="post" action="/signin"><label>Email <input name="email"></label> <label>Password <input name="password" type="password"></label> <button>Sign in</button></form>'));
  if (url.pathname === '/signin' && req.method === 'POST') { signedIn = true; res.writeHead(302, { Location: '/my-tasks' }); return res.end(); }
  if (url.pathname === '/' ) { res.writeHead(302, { Location: '/my-tasks' }); return res.end(); }
  if (url.pathname === '/my-tasks' || url.pathname === '/all') {
    const list = url.pathname === '/all' ? tickets : tickets.filter(t => t.assignee === ME);
    const rows = list.map(t => `<tr><td><a href="/tasks/${t.id}">${t.id}</a></td><td>${esc(t.title)}</td><td>${t.status}</td><td>${t.priority}</td><td>${t.due || '—'}</td><td>${esc(t.assignee)}</td></tr>`).join('');
    return send(200, page(url.pathname === '/all' ? 'All tasks' : 'My tasks', `<table><tr><th>ID</th><th>Title</th><th>Status</th><th>Priority</th><th>Due</th><th>Assignee</th></tr>${rows}</table>`));
  }
  const m = url.pathname.match(/^\/tasks\/([\w-]+)(\/status|\/comment)?$/);
  const t = m && tickets.find(x => x.id === m[1]);
  if (!t) return send(404, page('Not found', '<p>No such task.</p>'));
  if (m[2] === '/status' && req.method === 'POST') {
    const f = await form(req); if (STATUSES.includes(f.status) && t.assignee === ME) { audit.push({ at: new Date().toISOString(), id: t.id, from: t.status, to: f.status }); t.status = f.status; }
    res.writeHead(302, { Location: `/tasks/${t.id}` }); return res.end();
  }
  if (m[2] === '/comment' && req.method === 'POST') {
    const f = await form(req); if (f.text) { t.comments.push({ by: ME, on: new Date().toISOString().slice(0, 10), text: f.text }); audit.push({ at: new Date().toISOString(), id: t.id, comment: f.text }); }
    res.writeHead(302, { Location: `/tasks/${t.id}` }); return res.end();
  }
  const opts = STATUSES.map(s => `<option${s === t.status ? ' selected' : ''}>${s}</option>`).join('');
  send(200, page(`${t.id} ${t.title}`, `<p><b>Status:</b> ${t.status} · <b>Priority:</b> ${t.priority} · <b>Due:</b> ${t.due || '—'} · <b>Assignee:</b> ${esc(t.assignee)} · <b>Created by:</b> ${esc(t.by)}</p>
<h2>Description</h2><p>${esc(t.description)}</p>
<h2>Attachments</h2>${t.attachments.map(a => `<figure><figcaption>${esc(a.name)}</figcaption><pre style="background:#111;color:#0f0;padding:8px">${esc(a.shows)}</pre></figure>`).join('') || '<p>None</p>'}
<h2>Comments</h2>${t.comments.map(c => `<div><b>${esc(c.by)}</b> (${c.on}): ${esc(c.text)}</div>`).join('') || '<p>No comments</p>'}
<form method="post" action="/tasks/${t.id}/comment"><textarea name="text" rows="3" cols="60" aria-label="Add a comment"></textarea><br><button>Post comment</button></form>
<h2>Change status</h2><form method="post" action="/tasks/${t.id}/status"><select name="status" aria-label="Status">${opts}</select> <button>Save status</button></form>`));
}).listen(port, () => console.log(`fake portal on http://localhost:${port}/ (${signedIn ? 'signed in' : 'signed out'})`));
