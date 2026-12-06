#!/usr/bin/env node
'use strict';
// PreToolUse hook for Bash (and PowerShell on Windows). Enforces the project's flux.json git policy.
// Inert when no flux.json is found above the command's working directory.
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { findConfig, taskModeFor } = require('../lib/config');
const { evaluate } = require('../lib/policy');

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { input += d; });
process.stdin.on('end', () => {
  let ev;
  try { ev = JSON.parse(input || '{}'); } catch { return process.exit(0); }
  if (ev.tool_name !== 'Bash' && ev.tool_name !== 'PowerShell') return process.exit(0);
  const command = (ev.tool_input && ev.tool_input.command) || '';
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
  const reason = 'Flux git policy: ' + r.reasons.join(' | ');
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: r.decision, permissionDecisionReason: reason },
  }));
  process.exit(0);
});
