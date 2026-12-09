#!/usr/bin/env node
'use strict';
// Installs, removes or shows the background job that runs a detection check every N minutes.
//   node schedule.js install|remove|status <project folder> [--dry-run]
// macOS: a LaunchAgent in ~/Library/LaunchAgents. Windows: a Task Scheduler task. Linux: a crontab line.
// The job runs <project>/.velox/detect/launcher.js, which finds the current Velox install each time, so
// plugin updates do not break it. Outside working hours the check exits at once.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { findProject: findConfig } = require('../lib/config');

const [cmd, projectArg] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const dry = process.argv.includes('--dry-run');
const found = findConfig(path.resolve(projectArg || '.'));
if (!found) { console.error('No velox.json found.'); process.exit(1); }
const { config, dir } = found;
const every = config.detection.schedule.every;
const id = `${(config.project.name || path.basename(dir)).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.createHash('sha1').update(dir).digest('hex').slice(0, 6)}`;
const label = `com.usevelox.velox.detect.${id}`;
const DD = path.join(dir, '.velox', 'detect');
const launcher = path.join(DD, 'launcher.js');
const run = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...o });
const which = b => { try { return run(process.platform === 'win32' ? 'where' : 'which', [b]).split(/\r?\n/)[0].trim(); } catch { return null; } };
// The PATH entry for node (a stable link such as /opt/homebrew/opt/node@22/bin/node), not the
// versioned folder it resolves to, so a node update does not break the job.
const node = which('node') || process.execPath;
const say = s => console.log(s);

// PATH for the job: the folders of node, claude, gh and git, plus the usual system folders.
const tools = [node, which('claude') || path.join(os.homedir(), '.local', 'bin', 'claude'), which('gh'), which('git')].filter(Boolean);
const PATH = [...new Set([...tools.map(t => path.dirname(t)), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'])].join(path.delimiter);
const claudeBin = tools[1];

const LAUNCHER = `#!/usr/bin/env node
'use strict';
// Written by Velox. Finds the current Velox install and runs one detection check for this project.
const fs = require('fs'), os = require('os'), path = require('path');
const project = ${JSON.stringify(dir)};
const fallback = ${JSON.stringify(path.resolve(__dirname, '..'))};
let root = null;
try {
  const list = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude', 'plugins', 'installed_plugins.json'), 'utf8'));
  const plugins = list.plugins || list;
  for (const [k, v] of Object.entries(plugins)) if (k.startsWith('velox@') && v.length) root = v[v.length - 1].installPath;
} catch { /* not installed: development copy */ }
if (!root || !fs.existsSync(path.join(root, 'scripts', 'detect-check.js'))) root = fallback;
process.argv = [process.argv[0], path.join(root, 'scripts', 'detect-check.js'), project];
require(path.join(root, 'scripts', 'detect-check.js'));
`;

function writeLauncher() { fs.mkdirSync(DD, { recursive: true }); fs.writeFileSync(launcher, LAUNCHER); }

function mac() {
  const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', `${label}.plist`);
  const uid = process.getuid();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array><string>${node}</string><string>${launcher}</string></array>
  <key>StartInterval</key><integer>${every * 60}</integer>
  <key>RunAtLoad</key><false/>
  <key>WorkingDirectory</key><string>${dir}</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${PATH}</string><key>VELOX_CLAUDE_BIN</key><string>${claudeBin}</string></dict>
  <key>StandardOutPath</key><string>${path.join(DD, 'job.log')}</string>
  <key>StandardErrorPath</key><string>${path.join(DD, 'job.log')}</string>
</dict></plist>
`;
  if (cmd === 'install') {
    if (dry) return say(`Would write ${plist} and load it with launchctl (every ${every} min):\n${xml}`);
    writeLauncher();
    fs.mkdirSync(path.dirname(plist), { recursive: true });
    try { run('launchctl', ['bootout', `gui/${uid}`, plist]); } catch { /* not loaded */ }
    fs.writeFileSync(plist, xml);
    run('launchctl', ['bootstrap', `gui/${uid}`, plist]);
    say(`Installed: ${label}, every ${every} min (${plist}).`);
  } else if (cmd === 'remove') {
    if (dry) return say(`Would unload and delete ${plist}`);
    try { run('launchctl', ['bootout', `gui/${uid}`, plist]); } catch { /* not loaded */ }
    try { fs.unlinkSync(plist); } catch { /* gone */ }
    say(`Removed: ${label}.`);
  } else {
    let loaded = false;
    try { run('launchctl', ['print', `gui/${uid}/${label}`]); loaded = true; } catch { /* not loaded */ }
    say(`${loaded ? 'Installed' : 'Not installed'}: ${label}${loaded ? `, every ${every} min` : ''}`);
  }
}

function windows() {
  const task = `Velox detect ${id}`;
  const tr = `"${node}" "${launcher}"`;
  if (cmd === 'install') {
    if (dry) return say(`Would run: schtasks /Create /F /SC MINUTE /MO ${every} /TN "${task}" /TR ${tr}`);
    writeLauncher();
    run('schtasks', ['/Create', '/F', '/SC', 'MINUTE', '/MO', String(every), '/TN', task, '/TR', tr]);
    say(`Installed: task "${task}", every ${every} min.`);
  } else if (cmd === 'remove') {
    if (dry) return say(`Would run: schtasks /Delete /F /TN "${task}"`);
    try { run('schtasks', ['/Delete', '/F', '/TN', task]); } catch { /* gone */ }
    say(`Removed: task "${task}".`);
  } else {
    let ok = false; try { run('schtasks', ['/Query', '/TN', task]); ok = true; } catch { /* none */ }
    say(`${ok ? 'Installed' : 'Not installed'}: task "${task}"`);
  }
}

function linux() {
  const mark = `# ${label}`;
  const line = `*/${every} * * * * PATH=${PATH} VELOX_CLAUDE_BIN=${claudeBin} "${node}" "${launcher}" >> "${path.join(DD, 'job.log')}" 2>&1 ${mark}`;
  let current = ''; try { current = run('crontab', ['-l']); } catch { /* empty */ }
  const others = current.split('\n').filter(l => l && !l.endsWith(mark));
  if (cmd === 'status') return say(`${current.includes(mark) ? 'Installed' : 'Not installed'}: ${label}`);
  const next = cmd === 'install' ? [...others, line] : others;
  if (dry) return say(`Would set crontab to:\n${next.join('\n')}`);
  if (cmd === 'install') writeLauncher();
  execFileSync('crontab', ['-'], { input: next.join('\n') + '\n' });
  say(`${cmd === 'install' ? 'Installed' : 'Removed'}: ${label}`);
}

if (!['install', 'remove', 'status'].includes(cmd)) { console.error('usage: schedule.js install|remove|status <project folder> [--dry-run]'); process.exit(1); }
if (cmd === 'install' && !config.detection.options.includes('schedule'))
  console.log('Note: detection.options in velox.json does not include "schedule"; checks will exit until it does.');
if (process.platform === 'darwin') mac(); else if (process.platform === 'win32') windows(); else linux();
