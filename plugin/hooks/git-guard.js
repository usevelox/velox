#!/usr/bin/env node
'use strict';
// PreToolUse hook for Bash (and PowerShell on Windows). Enforces the project's velox.json git policy.
// Inert when no velox.json is found above the command's working directory.
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { findConfig, taskModeFor } = require('../lib/config');
const { evaluate, signInQuestion } = require('../lib/policy');

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { input += d; });
process.stdin.on('end', () => {
  let ev;
  try { ev = JSON.parse(input || '{}'); } catch { return process.exit(0); }
  if (ev.tool_name !== 'Bash' && ev.tool_name !== 'PowerShell') return process.exit(0);
  const command = (ev.tool_input && ev.tool_input.command) || '';
  // Using a login from the project's secrets files is the developer's call, every time.
  const signIn = signInQuestion(command);
  if (signIn) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: signIn.decision, permissionDecisionReason: signIn.reason } }));
    return process.exit(0);
  }
  if (!/\bgit\b/.test(command)) return process.exit(0);
  const cwd = ev.cwd || process.cwd();
  const ctx = {
    cwd,
    findConfig,
    taskMode: taskModeFor,
    realpath(p) { try { return fs.realpathSync(p); } catch { return p; } },
    currentBranch(dir) {
      try { const b = execFileSync('git', ['-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); return b || null; }
      catch { return null; }
    },
    readFile(f) { try { return fs.readFileSync(f, 'utf8').slice(0, 20000); } catch { return null; } },
    repoRoot(dir) {
      try { return execFileSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null; }
      catch { return null; }
    },
    stagedFiles(dir) {
      try { return execFileSync('git', ['-C', dir, 'diff', '--cached', '--name-only', '-z'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\0').filter(Boolean); }
      catch { return []; }
    },
    changedFiles(dir) {
      try {
        const top = execFileSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
        const out = execFileSync('git', ['-C', dir, 'status', '--porcelain', '-z', '--untracked-files=all'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
        return out.split('\0').filter(Boolean).map(l => path.join(top, l.slice(3).split(' -> ').pop()));
      } catch { return []; }
    },
  };
  const r = evaluate(command, ctx);
  if (r.decision === 'allow') return process.exit(0);
  // A commit approval is a plain question for the developer; a refusal names the rule it broke.
  const reason = r.decision === 'ask' ? r.reasons.join(' ') : 'Velox git policy: ' + r.reasons.join(' | ');
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: r.decision, permissionDecisionReason: reason },
  }));
  process.exit(0);
});
