'use strict';
// Velox was called Flux before 0.15.0. Moves a project set up under the old name to the new names, once:
//   flux.json -> velox.json (paths inside that start with .flux/ follow), .flux/ -> .velox/,
//   the repos' local git exclude lists gain the new names next to the old ones, and Flux's background
//   ticket check (if it was on) is removed and installed again under Velox's name.
// All or nothing: when a Velox file already exists next to an old one, or the old files are committed in
// a repo, nothing moves and one line says why.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const OLD = { file: 'flux.json', dir: '.flux', label: 'com.useflux.flux.detect.', task: 'Flux detect ' };
const NEW = { file: 'velox.json', dir: '.velox' };

// The folder at or above start that still has flux.json, unless a velox.json is found first.
function findLegacy(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, NEW.file))) return null;
    if (fs.existsSync(path.join(dir, OLD.file))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// Same id schedule.js gives a project's background check.
const scheduleId = (dir, name) =>
  `${(name || path.basename(dir)).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.createHash('sha1').update(dir).digest('hex').slice(0, 6)}`;

const defaultRun = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...o });

// Removes Flux's background check for this project. Returns true when one was there.
function removeOldSchedule(id, { platform, home, run }) {
  if (platform === 'darwin') {
    const plist = path.join(home, 'Library', 'LaunchAgents', `${OLD.label}${id}.plist`);
    if (!fs.existsSync(plist)) return false;
    try { run('launchctl', ['bootout', `gui/${process.getuid()}`, plist]); } catch { /* not loaded */ }
    fs.rmSync(plist, { force: true });
    return true;
  }
  if (platform === 'win32') {
    try { run('schtasks', ['/Query', '/TN', `${OLD.task}${id}`]); } catch { return false; }
    try { run('schtasks', ['/Delete', '/F', '/TN', `${OLD.task}${id}`]); } catch { /* gone */ }
    return true;
  }
  let current = '';
  try { current = run('crontab', ['-l']); } catch { return false; }
  const mark = `# ${OLD.label}${id}`;
  if (!current.split('\n').some(l => l.endsWith(mark))) return false;
  const next = current.split('\n').filter(l => l && !l.endsWith(mark));
  run('crontab', ['-'], { input: next.join('\n') + '\n' });
  return true;
}

// Adds the new names to a git exclude file wherever the old names are listed.
function updateExclude(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return false; }
  const lines = text.split(/\r?\n/).map(l => l.trim());
  const add = [];
  for (const [o, n] of [[`${OLD.dir}/`, `${NEW.dir}/`], [`/${OLD.dir}/`, `/${NEW.dir}/`], [OLD.file, NEW.file], [`/${OLD.file}`, `/${NEW.file}`]])
    if (lines.includes(o) && !lines.includes(n)) add.push(n);
  if (!add.length) return false;
  fs.writeFileSync(file, text + (text.endsWith('\n') || !text ? '' : '\n') + add.join('\n') + '\n');
  return true;
}

// The exclude file of the repo a folder is in, or null when it is not in a repo.
function excludeFileOf(folder, run) {
  try {
    const p = run('git', ['-C', folder, 'rev-parse', '--git-path', 'info/exclude']).trim();
    return p ? path.resolve(folder, p) : null;
  } catch { return null; }
}

// Moves the project in `dir` (the folder holding flux.json). Returns the lines to show the developer.
// opts: { platform, home, run, installSchedule(dir) } — injectable for tests.
function migrateProject(dir, opts = {}) {
  const platform = opts.platform || process.platform;
  const home = opts.home || os.homedir();
  const run = opts.run || defaultRun;
  const out = [];
  const oldFile = path.join(dir, OLD.file), newFile = path.join(dir, NEW.file);
  const oldDir = path.join(dir, OLD.dir), newDir = path.join(dir, NEW.dir);

  // All or nothing: never a half-moved project, never a renamed file that a repo tracks.
  const conflicts = [[oldFile, newFile], [oldDir, newDir]].filter(([o, n]) => fs.existsSync(o) && fs.existsSync(n)).map(([, n]) => path.basename(n));
  if (conflicts.length) return [`Not moved: ${conflicts.join(' and ')} already exist${conflicts.length > 1 ? '' : 's'} next to the old Flux files in ${dir}. Merge them by hand, then delete the old ones.`];
  let tracked = '';
  try { tracked = run('git', ['-C', dir, 'ls-files', '--', OLD.file, OLD.dir]).trim(); } catch { /* not a repo */ }
  if (tracked) return [`Not moved: ${tracked.split('\n').some(l => l.startsWith(OLD.dir)) ? `${OLD.dir}/` : OLD.file} is committed in the repo at ${dir}, so renaming it would change a shared file. Rename ${OLD.file} to ${NEW.file} and ${OLD.dir}/ to ${NEW.dir}/ in a commit of your own when your team agrees.`];

  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(oldFile, 'utf8')); } catch { /* unreadable: still moved, check-config reports it */ }
  const id = scheduleId(dir, raw && raw.project && raw.project.name);

  if (fs.existsSync(oldFile)) {
    const text = fs.readFileSync(oldFile, 'utf8').replace(/(^|["/\\])\.flux([/\\])/g, `$1${NEW.dir}$2`);
    fs.writeFileSync(newFile, text);
    fs.rmSync(oldFile);
    out.push(`Moved ${OLD.file} to ${NEW.file}.`);
  }
  if (fs.existsSync(oldDir)) { fs.renameSync(oldDir, newDir); out.push(`Moved ${OLD.dir}/ to ${NEW.dir}/.`); }

  // Git exclude lists: the project folder's repo and every configured repo.
  const folders = [dir, ...((raw && Array.isArray(raw.repos) ? raw.repos : []).map(r => r && r.path && path.resolve(dir, r.path)).filter(Boolean))];
  const files = [...new Set(folders.map(f => excludeFileOf(f, run)).filter(Boolean))];
  const changed = files.filter(updateExclude);
  if (changed.length) out.push(`Kept the new names out of git in ${changed.length} repo${changed.length > 1 ? 's' : ''} (local exclude list).`);

  // The old background check points at .flux/detect and looks for the old plugin: replace it.
  if (removeOldSchedule(id, { platform, home, run })) {
    fs.rmSync(path.join(newDir, 'detect', 'launcher.js'), { force: true });
    let ok = false;
    try { if (opts.installSchedule) { opts.installSchedule(dir); ok = true; } } catch { /* reported below */ }
    out.push(ok ? 'Moved the background ticket check to Velox.' : 'Removed Flux\'s background ticket check; turn it back on with /velox:detect on.');
  }
  return out;
}

// Finds and moves a not yet moved project at or above start. Returns { dir, lines } or null.
function migrateFrom(start, opts = {}) {
  const dir = findLegacy(start);
  if (!dir) return null;
  const lines = migrateProject(dir, opts);
  return lines.length ? { dir, lines } : null;
}

// Default installer: Velox's own schedule script.
const installSchedule = dir => defaultRun(process.execPath, [path.join(__dirname, '..', 'scripts', 'schedule.js'), 'install', dir]);

module.exports = { findLegacy, migrateProject, migrateFrom, updateExclude, scheduleId, installSchedule };
