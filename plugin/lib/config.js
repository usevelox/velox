'use strict';
const fs = require('fs');
const path = require('path');

const FILE = 'flux.json';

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
    source: 'manual',                 // manual | github
    repo: '',                         // github: owner/name holding the issues; '' = first repo's origin
    filter: { assignee: '@me', labels: [] },
    writeBack: 'link',                // none | link ("Closes #n" in the PR) | status (also post the status comment)
  },
  detection: { options: ['manual'] },
  report: { featuresDir: 'features', diagrams: true },
};

function merge(base, over) {
  if (Array.isArray(base) || Array.isArray(over)) return over === undefined ? base : over;
  if (typeof base !== 'object' || base === null) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over || {})) out[k] = merge(base[k], over[k]);
  return out;
}

// Walk up from startDir looking for flux.json. Returns {dir, file, config} or null.
// Throws ConfigError when a file exists but cannot be used.
function findConfig(startDir) {
  let dir = path.resolve(startDir);
  for (;;) {
    const file = path.join(dir, FILE);
    if (fs.existsSync(file)) {
      let raw;
      try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch (e) { throw new ConfigError(`${file} is not valid JSON: ${e.message}`); }
      const config = merge(DEFAULTS, raw);
      const errors = validate(config);
      if (errors.length) throw new ConfigError(`${file} is invalid:\n- ` + errors.join('\n- '));
      return { dir, file, config };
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
  const sources = ['manual', 'github'];
  if (!sources.includes(c.tickets.source)) errs.push(`tickets.source must be one of ${sources.join(', ')}`);
  if (c.tickets.repo && !/^[\w.-]+\/[\w.-]+$/.test(c.tickets.repo)) errs.push('tickets.repo must look like owner/name');
  if (!['none', 'link', 'status'].includes(c.tickets.writeBack)) errs.push('tickets.writeBack must be none, link or status');
  if (!Array.isArray(c.tickets.filter.labels)) errs.push('tickets.filter.labels must be an array of label names');
  if (!Array.isArray(c.secrets.paths)) errs.push('secrets.paths must be an array of globs');
  for (const [name, ref] of Object.entries(c.secrets.refs || {})) {
    if (!ref || typeof ref !== 'object' || !(ref.env || ref.file || ref.keychain))
      errs.push(`secrets.refs.${name} must say where the value lives: {env}, {file} or {keychain}; never the value`);
  }
  return errs;
}

module.exports = { FILE, DEFAULTS, ConfigError, findConfig, validate, merge };
