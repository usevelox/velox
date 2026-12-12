'use strict';
// Pure git policy. evaluate(command, ctx) -> {decision: 'allow'|'deny'|'ask', reasons: []}
// ctx: { cwd, findConfig(dir), currentBranch(dir), changedFiles(dir) }
const path = require('path');
const { splitSegments, tokenize } = require('./shell');
const { matcher } = require('./glob');

const WRITE_SUBS = new Set(['push', 'commit', 'add', 'stage', 'merge', 'rebase', 'cherry-pick', 'am', 'revert', 'branch']);
const AI_TRAILER = /(co-authored-by:[^\n]*\b(claude|anthropic)\b|generated with[^\n]*\bclaude\b|\bclaude code\b)/i;

function evaluate(command, ctx) {
  const results = [];
  if (!/\bgit\b/.test(command)) return { decision: 'allow', reasons: [] };
  let cwd = ctx.cwd;
  // Which git subcommands this command runs (to word a commit question: does it also stage files?).
  const subs = [];
  for (const seg of splitSegments(command)) {
    const t = tokenize(seg);
    const gi = t.findIndex(x => x === 'git' || /[\\/]git$/.test(x));
    if (gi < 0) continue;
    let i = gi + 1;
    while (i < t.length && t[i].startsWith('-')) i += ['-C', '-c', '--git-dir', '--work-tree'].includes(t[i]) ? 2 : 1;
    if (t[i]) subs.push(t[i]);
  }
  ctx = { ...ctx, stagesInCommand: subs.includes('add') || subs.includes('stage') };
  for (const seg of splitSegments(command)) {
    // strip subshell / group punctuation so "(cd x && git push origin main)" is seen whole
    const t = tokenize(seg).map(x => x.replace(/^[({]+/, '').replace(/[)}]+$/, '')).filter(Boolean);
    if (!t.length) continue;
    let k = 0;
    while (k < t.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(t[k])) k++; // env assignments
    const cmd = t[k];
    if (cmd === 'cd' || cmd === 'pushd') { if (t[k + 1] && !t[k + 1].startsWith('-')) cwd = path.resolve(cwd, t[k + 1]); continue; }
    // git may be preceded by then/do/time/env/command/sudo/nice/xargs...: take the first git token anywhere
    const gi = t.findIndex((x, i) => i >= k && (x === 'git' || /[\\/]git$/.test(x)));
    if (gi < 0) continue;
    const r = evaluateGit(t.slice(gi + 1), cwd, ctx, command);
    if (r) results.push(r);
  }
  const deny = results.filter(r => r.decision === 'deny');
  if (deny.length) return { decision: 'deny', reasons: deny.map(r => r.reason) };
  const ask = results.filter(r => r.decision === 'ask');
  if (ask.length) return { decision: 'ask', reasons: ask.map(r => r.reason) };
  return { decision: 'allow', reasons: [] };
}

function evaluateGit(args, cwd, ctx, fullCommand) {
  let dir = cwd, i = 0;
  const takesArg = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix']);
  while (i < args.length && args[i].startsWith('-')) {
    const a = args[i];
    if (a === '-C') { dir = path.resolve(dir, args[i + 1] || '.'); i += 2; continue; }
    if (takesArg.has(a)) { i += 2; continue; }
    i++;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  if (!sub) return null;

  let found;
  try { found = ctx.findConfig(dir); }
  catch (e) {
    if (WRITE_SUBS.has(sub)) return { decision: 'deny', reason: `Velox config problem, git "${sub}" refused until it is fixed: ${e.message}` };
    return null;
  }
  if (!found) return null; // no Velox project here: inert
  const { config, dir: root } = found;
  const g = config.git;
  const isProtected = b => !!b && g.protected.includes(b.replace(/^refs\/heads\//, ''));
  const secret = matcher(config.secrets.paths);
  const real = ctx.realpath || (x => x);
  const realRoot = real(root);
  const rel = p => path.relative(realRoot, real(path.resolve(dir, p))).replace(/\\/g, '/');
  const branch = () => ctx.currentBranch(dir);
  const featureMode = g.mode === 'pr' || g.mode === 'branch-only';

  switch (sub) {
    case 'push': return push(rest, { g, isProtected, branch, featureMode });
    case 'commit': {
      if (rest.includes('--dry-run')) return null;
      const b = branch();
      if (featureMode && isProtected(b)) return deny(`commit on protected branch "${b}". Create a feature branch first (pattern ${g.branchPattern}).`);
      if (featureMode && b === null) return deny('cannot determine the current branch; refusing to commit blindly.');
      const msgs = [];
      for (let j = 0; j < rest.length; j++) {
        const a = rest[j];
        if (a === '-m' || a === '--message' || a === '--trailer') msgs.push(rest[++j] || '');
        else if (a.startsWith('--message=') || a.startsWith('--trailer=')) msgs.push(a.slice(a.indexOf('=') + 1));
        else if (a.startsWith('-m') && a.length > 2) msgs.push(a.slice(2));
      }
      // A message from a file (-F <file>) or a here-document (-F - <<EOF) counts as the message too.
      for (let j = 0; j < rest.length; j++) {
        const a = rest[j];
        const f = (a === '-F' || a === '--file') ? rest[j + 1] : a.startsWith('--file=') ? a.slice(7) : (a.startsWith('-F') && a.length > 2 ? a.slice(2) : null);
        if (f == null) continue;
        if (f === '-') { const h = heredoc(fullCommand || ''); if (h != null) msgs.push(h); }
        else if (ctx.readFile) { const txt = ctx.readFile(path.resolve(dir, f)); if (txt != null) msgs.push(txt); }
      }
      if (g.commit.aiAttribution === false && (msgs.some(m => AI_TRAILER.test(m)) || AI_TRAILER.test(fullCommand || '')))
        return deny('commit message carries an AI attribution line, which this project forbids (git.commit.aiAttribution=false).');
      const paths = positionals(rest, new Set(['-m', '--message', '--trailer', '--author', '--date', '-F', '--file', '-t', '--template', '-C', '-c', '--fixup', '--squash', '--reuse-message', '--reedit-message', '--cleanup']));
      const hit = secretHits(paths.map(rel), secret);
      if (hit.length) return deny(`commit would include secret paths: ${hit.join(', ')}`);
      if (rest.includes('-a') || rest.includes('--all') || rest.some(a => /^-[a-z]*a[a-z]*$/.test(a))) {
        const hits = secretHits(ctx.changedFiles(dir).map(rel), secret);
        if (hits.length) return deny(`commit -a would include secret paths: ${hits.join(', ')}`);
      }
      // Auto and hybrid tasks commit without the prompt; every rule above still applies.
      const mode = ctx.taskMode ? ctx.taskMode(root, b) : null;
      if (g.commit.needsApproval && mode !== 'auto' && mode !== 'hybrid')
        return { decision: 'ask', approval: true, reason: commitQuestion({ dir, b, msgs, ctx }) };
      return null;
    }
    case 'add': case 'stage': {
      const paths = positionals(rest, new Set(['--chmod', '--pathspec-from-file']));
      const sweeping = rest.some(a => ['-A', '--all', '-u', '--update', '--no-ignore-removal'].includes(a)) || paths.some(p => p === '.' || p === ':/' || p === '*');
      let hits = secretHits(paths.filter(p => p !== '.' && p !== ':/' && p !== '*').map(rel), secret);
      if (sweeping) hits = hits.concat(secretHits(ctx.changedFiles(dir).map(rel), secret));
      if (hits.length) return deny(`refusing to stage secret paths: ${[...new Set(hits)].join(', ')} (secrets.paths in velox.json)`);
      return null;
    }
    case 'merge': case 'cherry-pick': case 'am': case 'revert': case 'rebase': {
      const b = branch();
      if (featureMode && isProtected(b)) return deny(`git ${sub} on protected branch "${b}" would create or rewrite commits there. Work on a feature branch.`);
      return null;
    }
    case 'branch': {
      if (rest.some(a => ['-d', '-D', '--delete', '-m', '-M', '--move'].includes(a)) && positionals(rest, new Set()).some(isProtected))
        return deny('refusing to delete or rename a protected branch.');
      return null;
    }
    default: return null;
  }
}

function push(rest, { g, isProtected, branch, featureMode }) {
  if (rest.includes('-n') || rest.includes('--dry-run')) return null;
  if (g.mode === 'local-only' || g.mode === 'patch') return deny(`git.mode is "${g.mode}": pushing is not allowed in this project.`);
  let del = false, all = false;
  const argOpts = new Set(['-o', '--push-option', '--receive-pack', '--exec', '--repo', '--recurse-submodules', '--signed', '--force-with-lease', '--force-if-includes']);
  const pos = [];
  for (let j = 0; j < rest.length; j++) {
    const a = rest[j];
    if (a === '-d' || a === '--delete') del = true;
    else if (a === '--all' || a === '--branches' || a === '--mirror') all = true;
    else if (argOpts.has(a) && !['--force-with-lease', '--force-if-includes'].includes(a)) j++;
    else if (a.startsWith('-')) continue;
    else pos.push(a);
  }
  if (all) return deny('git push --all/--mirror cannot be checked against protected branches; push one branch.');
  const refspecs = pos.slice(1);
  const targets = [];
  if (!refspecs.length) {
    const b = branch();
    if (!b) return deny('cannot determine which branch a bare "git push" would update; name the branch.');
    targets.push(b);
  }
  for (let s of refspecs) {
    if (s.startsWith('+')) s = s.slice(1);
    if (del) { targets.push(s); continue; }
    const idx = s.indexOf(':');
    let dst = idx >= 0 ? s.slice(idx + 1) : s;
    if (dst === '' && idx >= 0) dst = s.slice(0, idx); // ":x" is a delete of x? no: ":x" deletes x -> dst is x
    if (idx === 0) dst = s.slice(1);
    if (dst === 'HEAD') { const b = branch(); if (!b) return deny('push HEAD: cannot determine the current branch.'); dst = b; }
    if (dst.startsWith('refs/tags/')) continue;
    targets.push(dst);
  }
  const bad = targets.filter(isProtected);
  if (bad.length) return deny(`push to protected branch "${bad[0]}" is not allowed (git.mode=${g.mode}, base=${g.base}). Push a feature branch and open a pull request.`);
  if (g.mode === 'pr' && !featureMode) return null;
  return null;
}

function positionals(rest, optsWithArg) {
  const out = [];
  for (let j = 0; j < rest.length; j++) {
    const a = rest[j];
    if (a === '--') { out.push(...rest.slice(j + 1)); break; }
    if (optsWithArg.has(a)) { j++; continue; }
    if (a.startsWith('-')) continue;
    out.push(a);
  }
  return out;
}
function secretHits(rels, secret) { return rels.filter(r => r && !r.startsWith('..') && secret(r)); }
function deny(reason) { return { decision: 'deny', reason }; }

// The body of the first here-document in a command (git commit -F - <<'EOF' ... EOF).
function heredoc(command) {
  const m = command.match(/<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[^\n]*\n([\s\S]*?)\n\s*\2\s*(?:\n|$)/);
  return m ? m[3] : null;
}

// The plain question the developer sees before a commit: what, where, and why they are asked.
function commitQuestion({ dir, b, msgs, ctx }) {
  const subject = (msgs.find(m => m && m.trim()) || '').trim().split('\n')[0].slice(0, 100);
  const stagesToo = !!ctx.stagesInCommand;
  let what = 'the staged changes';
  if (stagesToo) what = 'the files this command stages';
  else if (ctx.stagedFiles) {
    const n = (ctx.stagedFiles(dir) || []).length;
    what = n === 1 ? '1 file' : `${n} files`;
  }
  const repo = path.basename(ctx.repoRoot ? (ctx.repoRoot(dir) || dir) : dir);
  return `Commit ${what} in ${repo} on branch ${b}${subject ? ` with the message "${subject}"` : ''}? ` +
    'You chose to approve every commit in this project.';
}

// Signing in with a login from the project's secrets files (scripts/sign-in.js go) always asks the
// developer, in words that say where and with which login. Returns { decision, reason } or null.
function signInQuestion(command) {
  if (!/sign-in\.js/.test(command)) return null;
  const segments = splitSegments(command);
  const words = segments.map(tokenize).find(w => w.some(x => /(^|[\\/])sign-in\.js$/.test(x)));
  if (!words) return null;
  const args = words.slice(words.findIndex(x => /(^|[\\/])sign-in\.js$/.test(x)) + 1);
  if (args[0] !== 'go') return null;
  if (segments.length > 1 || /[`]|\$\(/.test(command)) return { decision: 'deny', reason: 'Velox: run the sign-in as a command of its own, so the developer sees exactly what they allow.' };
  const opt = n => { const i = args.indexOf(`--${n}`); return i < 0 ? '' : args[i + 1] || ''; };
  let host = opt('at'); try { host = new URL(host).host; } catch { /* the script refuses it */ }
  return { decision: 'ask', reason: `Let Velox sign in to ${host} with the login in ${opt('file')} ("${opt('password')}")? It is read and typed inside Velox's browser on this machine; Claude never sees the password.` };
}

module.exports = { evaluate, signInQuestion, AI_TRAILER };
