#!/usr/bin/env node
'use strict';
// A notification on the developer's own machine, with what the OS already has:
// macOS notification centre, a Windows toast through PowerShell, notify-send on Linux,
// a terminal bell anywhere else. Never fails the caller.
//   node notify.js "<title>" "<message>" [project folder]
// Skipped when velox.json sets notify.machine to false.
const { execFileSync } = require('child_process');
const path = require('path');

const [title = 'Velox', message = '', project] = process.argv.slice(2);

try {
  const { findProject: findConfig } = require('../lib/config');
  const found = findConfig(path.resolve(project || '.'));
  if (found && found.config.notify && found.config.notify.machine === false) process.exit(0);
} catch { /* a config problem must not block a notification */ }

const quiet = { stdio: 'ignore', timeout: 10000 };
function tryRun(cmd, args, opts = {}) {
  try { execFileSync(cmd, args, { ...quiet, ...opts }); return true; } catch { return false; }
}

let shown = false;
if (process.platform === 'darwin') {
  // Text goes in as arguments, never into the script, so quotes in it cannot break out.
  shown = tryRun('osascript', ['-e', 'on run argv', '-e',
    'display notification (item 2 of argv) with title (item 1 of argv)', '-e', 'end run', title, message]);
} else if (process.platform === 'win32') {
  // Windows toast with built-in APIs; text passed through environment variables, XML-escaped.
  const ps = [
    '$ErrorActionPreference = "Stop"',
    '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null',
    '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null',
    '$t = [Security.SecurityElement]::Escape($env:VELOX_N_TITLE)',
    '$m = [Security.SecurityElement]::Escape($env:VELOX_N_MSG)',
    '$x = New-Object Windows.Data.Xml.Dom.XmlDocument',
    '$x.LoadXml("<toast><visual><binding template=`"ToastGeneric`"><text>$t</text><text>$m</text></binding></visual></toast>")',
    '$app = "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe"',
    '[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($x))',
  ].join('; ');
  const env = { ...process.env, VELOX_N_TITLE: title, VELOX_N_MSG: message };
  shown = tryRun('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env })
    || tryRun('pwsh', ['-NoProfile', '-NonInteractive', '-Command', ps], { env });
} else {
  shown = tryRun('notify-send', ['--app-name=Velox', title, message]);
}
if (!shown) process.stderr.write('\x07');
console.log(shown ? 'notified' : 'no notification service found; rang the terminal bell');
