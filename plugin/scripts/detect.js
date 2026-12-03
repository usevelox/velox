#!/usr/bin/env node
'use strict';
// Proposes a flux.json for a project folder: repos found, stack per repo, four verbs, git facts.
// Usage: node detect.js <project-dir>   (prints JSON; never reads secret values)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const dir = path.resolve(process.argv[2] || '.');
const git = (d, args) => { try { return execFileSync('git', ['-C', d, ...args], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const has = (d, f) => fs.existsSync(path.join(d, f));
const anyExt = (d, exts) => { try { return fs.readdirSync(d).some(f => exts.some(e => f.endsWith(e))); } catch { return false; } };

function detectStack(d) {
  const r = { stack: 'unknown', verbs: {} };
  if (has(d, 'package.json')) {
    const pm = has(d, 'pnpm-lock.yaml') ? 'pnpm' : has(d, 'yarn.lock') ? 'yarn' : has(d, 'bun.lockb') || has(d, 'bun.lock') ? 'bun' : 'npm';
    let scripts = {}; try { scripts = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).scripts || {}; } catch {}
    const run = s => scripts[s] ? `${pm} run ${s}` : undefined;
    r.stack = `node (${pm})`;
    r.verbs = { build: run('build'), test: run('test'), lint: run('lint') || run('typecheck'), run: run('dev') || run('start') };
  } else if (anyExt(d, ['.sln', '.slnx', '.csproj'])) {
    r.stack = 'dotnet'; r.verbs = { build: 'dotnet build', test: 'dotnet test', lint: 'dotnet format --verify-no-changes', run: 'dotnet run' };
  } else if (has(d, 'go.mod')) {
    r.stack = 'go'; r.verbs = { build: 'go build ./...', test: 'go test ./...', lint: 'go vet ./...', run: 'go run .' };
  } else if (has(d, 'Cargo.toml')) {
    r.stack = 'rust'; r.verbs = { build: 'cargo build', test: 'cargo test', lint: 'cargo clippy', run: 'cargo run' };
  } else if (has(d, 'pyproject.toml') || has(d, 'requirements.txt')) {
    r.stack = 'python'; r.verbs = { build: undefined, test: 'pytest', lint: 'ruff check .', run: undefined };
  } else if (has(d, 'pom.xml')) {
    r.stack = 'java (maven)'; r.verbs = { build: 'mvn -q package', test: 'mvn -q test', lint: undefined, run: undefined };
  } else if (has(d, 'build.gradle') || has(d, 'build.gradle.kts')) {
    r.stack = 'java/kotlin (gradle)'; r.verbs = { build: './gradlew build', test: './gradlew test', lint: undefined, run: undefined };
  } else if (has(d, 'Makefile')) {
    r.stack = 'make'; r.verbs = { build: 'make', test: 'make test', lint: undefined, run: undefined };
  }
  for (const k of Object.keys(r.verbs)) if (r.verbs[k] === undefined) r.verbs[k] = null;
  return r;
}

function gitFacts(d) {
  if (!has(d, '.git')) return null;
  const remote = git(d, ['remote', 'get-url', 'origin']).replace(/\/\/[^@/]+@/, '//');
  const branches = git(d, ['branch', '--format=%(refname:short)']).split('\n').filter(Boolean);
  const remoteBranches = git(d, ['branch', '-r', '--format=%(refname:short)']).split('\n').filter(Boolean).map(b => b.replace(/^origin\//, ''));
  const all = [...new Set([...branches, ...remoteBranches])];
  const baseGuess = ['develop', 'development', 'dev', 'main', 'master'].find(b => all.includes(b)) || null;
  return { remote: remote || null, current: git(d, ['rev-parse', '--abbrev-ref', 'HEAD']) || null, branches: all, baseGuess };
}

const candidates = [dir, ...fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules').map(e => path.join(dir, e.name))];
const repos = candidates.filter(d => has(d, '.git')).map(d => ({
  name: path.basename(d), path: path.relative(dir, d) || '.', ...detectStack(d), git: gitFacts(d),
}));
const bases = repos.map(r => r.git && r.git.baseGuess).filter(Boolean);
const baseGuess = bases[0] || 'main';
const protectedGuess = [...new Set(['main', 'master', baseGuess])];
const secretsSeen = candidates.flatMap(d => ['.env', '.env.local', '.secrets', 'secrets', 'credentials.json'].filter(f => has(d, f)).map(f => path.relative(dir, path.join(d, f))));
process.stdout.write(JSON.stringify({ projectDir: dir, projectName: path.basename(dir), repos, git: { baseGuess, protectedGuess }, secretsSeen }, null, 2) + '\n');
