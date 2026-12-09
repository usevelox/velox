'use strict';
const fs = require('fs');
const path = require('path');

const { hostOf, hasTestLabel, isTestAccountSource } = require('./apptest');
const { validateServices } = require('./services');

const FILE = 'velox.json';
// Velox was called Flux before 0.15.0. A project not yet moved still has flux.json and .flux/; the
// loader reads them (so the git guard stays on), and lib/migrate.js moves them once.
const LEGACY_FILE = 'flux.json';

class ConfigError extends Error {}

const DEFAULTS = {
  version: 1,
  project: { name: '' },
  repos: [],
  git: {
    mode: 'pr',                       // pr | branch-only | local-only | patch
    base: 'main',
    protected: ['main', 'master'],
    branchPattern: 'feat/{id}-{slug}',
    commit: { format: '{type}({scope}): {desc} [#{id}]', aiAttribution: false, needsApproval: true },
    pr: { draft: true },              // Ship opens pull requests as drafts unless set to false
  },
  secrets: { paths: ['**/.env', '**/.env.*', '.secrets/**', '**/*.pem', '**/*.key'], refs: {} },
  tickets: {
    source: 'manual',                 // manual | github | browser (a web portal, through a recipe)
    recipe: '.velox/portal.md',        // browser: the portal recipe, relative to the project folder
    repo: '',                         // github: owner/name holding the issues; '' = first repo's origin
    filter: { assignee: '@me', labels: [] },
    writeBack: 'link',                // none | link ("Closes #n" in the PR) | status (also post the status comment)
  },
  detection: {
    options: ['manual'],              // manual | schedule (email, webhook later)
    schedule: { every: 30, days: ['mon', 'tue', 'wed', 'thu', 'fri'], from: '09:00', to: '18:00', model: 'haiku' },
  },
  report: { featuresDir: 'features', diagrams: true },
  modes: {
    default: 'ask',                   // ask (each task) | hands-on | hybrid | auto
    autoPrDraft: false,               // auto mode opens the PR ready for review unless set to true
    sensitive: ['**/migrations/**', '**/*.sql', '.github/workflows/**', '**/*pipeline*.yml',
      '**/Dockerfile', '**/*auth*/**', '**/*permission*/**', '**/*security*/**'],
  },
  notify: { machine: true },          // a notification on the developer's machine at each gate
  // The developer's own app, for trying a change in the browser (Verify). Test accounts are stored
  // by where they live (a seed, fixture or example file), never by value; used only on a test host.
  // services: what Verify may start on this machine, e.g. { name, repo, start, ready, needs, stop, wait }.
  app: { repo: null, url: null, testHosts: [], accounts: [], services: [] },
};

const MODES = ['hands-on', 'hybrid', 'auto'];

function merge(base, over) {
  if (Array.isArray(base) || Array.isArray(over)) return over === undefined ? base : over;
  if (typeof base !== 'object' || base === null) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over || {})) out[k] = merge(base[k], over[k]);
  return out;
}

// Walk up from startDir looking for velox.json (or a not yet moved flux.json). Returns {dir, file, config} or null.
// Throws ConfigError when a file exists but cannot be used.
function findConfig(startDir) {
  let dir = path.resolve(startDir);
  for (;;) {
    let file = path.join(dir, FILE), legacy = false;
    if (!fs.existsSync(file) && fs.existsSync(path.join(dir, LEGACY_FILE))) { file = path.join(dir, LEGACY_FILE); legacy = true; }
    if (fs.existsSync(file)) {
      let raw;
      try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch (e) { throw new ConfigError(`${file} is not valid JSON: ${e.message}`); }
      const config = merge(DEFAULTS, raw);
      const errors = validate(config);
      if (errors.length) throw new ConfigError(`${file} is invalid:\n- ` + errors.join('\n- '));
      return legacy ? { dir, file, config, legacy } : { dir, file, config };
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function validate(c) {
  const errs = [];
  const modes = ['pr', 'branch-only', 'local-only', 'patch'];
  if (!modes.includes(c.git.mode)) errs.push(`git.mode must be one of ${modes.join(', ')}`);
  if (!Array.isArray(c.git.protected)) errs.push('git.protected must be an array of branch names');
  if (typeof c.git.base !== 'string' || !c.git.base) errs.push('git.base must be a branch name');
  if (['pr', 'branch-only'].includes(c.git.mode) && !c.git.protected.includes(c.git.base))
    errs.push(`git.base "${c.git.base}" should be listed in git.protected for mode "${c.git.mode}"`);
  if (!Array.isArray(c.repos)) errs.push('repos must be an array');
  else c.repos.forEach((r, i) => {
    if (!r || typeof r.path !== 'string') errs.push(`repos[${i}].path is required`);
    if (r && r.verbs && typeof r.verbs !== 'object') errs.push(`repos[${i}].verbs must be an object`);
    if (r && r.account !== undefined && (typeof r.account !== 'string' || !r.account))
      errs.push(`repos[${i}].account must be the login of the git host account that pushes this repo`);
  });
  if (typeof c.git.pr.draft !== 'boolean') errs.push('git.pr.draft must be true or false');
  const sources = ['manual', 'github', 'browser'];
  if (!sources.includes(c.tickets.source)) errs.push(`tickets.source must be one of ${sources.join(', ')}`);
  if (c.tickets.repo && !/^[\w.-]+\/[\w.-]+$/.test(c.tickets.repo)) errs.push('tickets.repo must look like owner/name');
  if (!['none', 'link', 'status'].includes(c.tickets.writeBack)) errs.push('tickets.writeBack must be none, link or status');
  if (!Array.isArray(c.tickets.filter.labels)) errs.push('tickets.filter.labels must be an array of label names');
  if (![...MODES, 'ask'].includes(c.modes.default)) errs.push(`modes.default must be ask, ${MODES.join(', ')}`);
  if (!Array.isArray(c.modes.sensitive)) errs.push('modes.sensitive must be an array of globs');
  if (typeof c.notify.machine !== 'boolean') errs.push('notify.machine must be true or false');
  const sch = c.detection.schedule, DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  if (!Array.isArray(c.detection.options) || c.detection.options.some(o => !['manual', 'schedule'].includes(o)))
    errs.push('detection.options may contain manual and schedule (email and webhook are not built yet)');
  if (!Number.isInteger(sch.every) || sch.every < 5 || sch.every > 1440) errs.push('detection.schedule.every must be minutes between 5 and 1440');
  if (!Array.isArray(sch.days) || !sch.days.length || sch.days.some(d => !DAYS.includes(d))) errs.push(`detection.schedule.days must list days from ${DAYS.join(', ')}`);
  for (const k of ['from', 'to']) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(sch[k] || '')) errs.push(`detection.schedule.${k} must be HH:MM (24h)`);
  if (!Array.isArray(c.secrets.paths)) errs.push('secrets.paths must be an array of globs');
  for (const [name, ref] of Object.entries(c.secrets.refs || {})) {
    if (!ref || typeof ref !== 'object' || !(ref.env || ref.file || ref.keychain))
      errs.push(`secrets.refs.${name} must say where the value lives: {env}, {file} or {keychain}; never the value`);
  }
  const app = c.app || {};
  errs.push(...validateServices(app.services || [], c.repos.map(r => r.name)));
  if (app.url != null && !hostOf(app.url)) errs.push('app.url must be an address such as http://localhost:3000');
  if (app.repo != null && !c.repos.some(r => r.name === app.repo)) errs.push(`app.repo "${app.repo}" is not one of the repos`);
  if (!Array.isArray(app.testHosts)) errs.push('app.testHosts must be a list of test server addresses');
  else for (const h of app.testHosts) if (!hasTestLabel(hostOf(h) || h))
    errs.push(`app.testHosts: ${h} does not look like a test server (its name needs a staging, dev, test, qa or similar part)`);
  if (!Array.isArray(app.accounts)) errs.push('app.accounts must be a list');
  else app.accounts.forEach((a, i) => {
    if (!a || typeof a !== 'object' || !a.role || !a.from) errs.push(`app.accounts[${i}] needs a role and a from (the file it comes from)`);
    else if (!isTestAccountSource(a.from)) errs.push(`app.accounts[${i}].from must be a seed, fixture, example or test file inside the project, never a secrets file`);
    if (a && (a.password || a.secret || a.token)) errs.push(`app.accounts[${i}] must say where the account lives, never hold its password`);
  });
  return errs;
}

// The mode of the task working on `branch`, from .velox/tasks/*/task.json under the project root.
function taskModeFor(root, branch) {
  if (!branch) return null;
  let dir = path.join(root, '.velox', 'tasks');
  if (!fs.existsSync(dir)) dir = path.join(root, '.flux', 'tasks'); // not yet moved from Flux
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return null; }
  for (const n of names) {
    try {
      const t = JSON.parse(fs.readFileSync(path.join(dir, n, 'task.json'), 'utf8'));
      if (t && MODES.includes(t.mode) && Object.values(t.branches || {}).includes(branch)) return t.mode;
    } catch { /* no task.json or unreadable: not this task */ }
  }
  return null;
}

// findConfig for scripts: first moves a project set up when Velox was called Flux (lib/migrate.js),
// then loads it. found.moved = { lines } says what moved, or why not. The git guard uses findConfig
// alone, so a hook never moves files.
function findProject(startDir) {
  let moved = null;
  try {
    const m = require('./migrate');
    moved = m.migrateFrom(startDir, { installSchedule: m.installSchedule });
  } catch (e) { moved = { lines: [`Could not move this project from Flux's names: ${e.message}`] }; }
  const found = findConfig(startDir);
  if (found && moved) found.moved = moved;
  return found;
}

module.exports = { FILE, LEGACY_FILE, findProject, DEFAULTS, MODES, ConfigError, findConfig, validate, merge, taskModeFor };
