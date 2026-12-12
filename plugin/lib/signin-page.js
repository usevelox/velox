'use strict';
// Runs inside Velox's browser server for every tab (--init-page in .mcp.json). When the developer has
// allowed a sign-in (scripts/sign-in.js, behind the guard's question), it reads the login from the
// project's file, types it into the sign-in form on the allowed test host and reports only whether it
// worked. The password is hidden from everything the browser tools return.
const fs = require('fs');
const path = require('path');
const { requestDir, checkSignIn, readLogin } = require('./logins');

const pages = new Set();
let timer = null, busy = false;

const USER_FIELD = ['input[autocomplete="username"]', 'input[type="email"]', 'input[name*="user" i]', 'input[name*="email" i]',
  'input[name*="login" i]', 'input[name*="phone" i]', 'input[id*="user" i]', 'input[id*="email" i]', 'input[type="tel"]', 'input[type="text"]', 'input:not([type])'];
const PASS_FIELD = 'input[type="password"]';

const hostOfPage = p => { try { return new URL(p.url()).host; } catch { return null; } };
async function visible(page, selectors) {
  for (const s of [].concat(selectors)) {
    const l = page.locator(s).filter({ visible: true }).first();
    if (await l.count().catch(() => 0)) return l;
  }
  return null;
}
async function waitFor(fn, ms) {
  for (const end = Date.now() + ms; ;) {
    const v = await fn(); if (v) return v;
    if (Date.now() > end) return null;
    await new Promise(r => setTimeout(r, 250));
  }
}

// The browser tools pass everything they return or save through redactSecrets: hide the password there.
function hide(page, value) {
  const sym = Object.getOwnPropertySymbols(page).find(s => s.description === 'tabSymbol');
  const ctx = sym && page[sym] && page[sym].context;
  if (!ctx || typeof ctx.redactSecrets !== 'function') throw new Error('this browser version cannot hide the password');
  const forms = [...new Set([value, JSON.stringify(value).slice(1, -1), encodeURIComponent(value), new URLSearchParams({ v: value }).toString().slice(2)])];
  const before = ctx.redactSecrets.bind(ctx);
  ctx.redactSecrets = text => forms.reduce((t, f) => t.replaceAll(f, '[password hidden]'), before(text));
}

async function signIn(page, job) {
  const refused = checkSignIn(job);
  if (refused) return { ok: false, reason: refused };
  const login = readLogin(job);
  const onHost = () => { if (hostOfPage(page) !== job.host) throw new Error(`the page moved to ${hostOfPage(page)}, which was not allowed`); };
  hide(page, login.password);

  let pass = await visible(page, PASS_FIELD);
  const userField = await visible(page, USER_FIELD);
  if (login.user && userField) { onHost(); await userField.fill(login.user, { timeout: 5000 }); }
  if (!pass) { // asks for the name first, then the password
    if (!login.user || !userField) return { ok: false, reason: 'no sign-in form on the page' };
    await userField.press('Enter');
    pass = await waitFor(() => visible(page, PASS_FIELD), 10000);
    if (!pass) return { ok: false, reason: 'the page never asked for a password' };
  }
  onHost();
  await pass.fill(login.password, { timeout: 5000 });
  await pass.press('Enter');
  // Gone once can be a page that is still loading: it must still be gone a moment later.
  const gone = await waitFor(async () => {
    if (await visible(page, PASS_FIELD)) return false;
    await page.waitForLoadState('load', { timeout: 10000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 1200));
    return !(await visible(page, PASS_FIELD));
  }, 15000);
  if (!gone) {
    await pass.fill('', { timeout: 2000 }).catch(() => {});
    return { ok: false, reason: 'the app did not accept the login (the sign-in form is still there)' };
  }
  return { ok: true };
}

async function look() {
  if (busy) return;
  const dir = requestDir();
  let names = [];
  try { names = fs.readdirSync(dir).filter(n => n.endsWith('.request.json')); } catch { return; }
  for (const n of names) {
    const file = path.join(dir, n);
    let job; try { job = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
    const page = [...pages].reverse().find(p => !p.isClosed() && hostOfPage(p) === job.host);
    if (!page || Date.now() > job.expires) continue;
    try { fs.unlinkSync(file); } catch { continue; } // another Velox browser took it
    busy = true;
    let result;
    try { result = await signIn(page, job); }
    catch (e) { result = { ok: false, reason: String(e.message).split('\n')[0].slice(0, 200) }; }
    finally { busy = false; }
    // Playwright can quote what it typed in an error: never pass a value on.
    try { const l = readLogin(job); for (const v of [l.password, l.user]) if (v && result.reason) result.reason = result.reason.replaceAll(v, '[hidden]'); } catch { /* no values */ }
    fs.writeFileSync(path.join(dir, n.replace('.request.json', '.result.json')), JSON.stringify(result), { mode: 0o600 });
  }
}

module.exports = {
  default: async ({ page }) => {
    pages.add(page);
    page.on('close', () => pages.delete(page));
    if (!timer) { timer = setInterval(() => look().catch(() => {}), 500); timer.unref(); }
  },
};
