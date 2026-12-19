'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);

function discoverEverything(env = process.env, home = os.homedir(), name = 'es.exe', extra = '') {
  const local = dir => !!dir && path.isAbsolute(dir) && !/^[/\\]{2}/.test(dir);
  const downloads = path.join(home, 'Downloads');
  const dirs = [
    extra,
    ...String(env.PATH || env.Path || '').split(path.delimiter).map(dir => dir.trim().replace(/^"|"$/g, '')),
    ...[env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')]
      .filter(local).map(dir => path.join(dir, 'Everything')),
    downloads, path.join(downloads, 'ES'), path.join(downloads, 'Everything'),
  ];
  try {
    for (const entry of fs.readdirSync(downloads, { withFileTypes: true })) {
      if (entry.isDirectory() && /^(?:es(?:[-_. ]|$)|everything(?:[-_. ]|$))/i.test(entry.name)) dirs.push(path.join(downloads, entry.name));
    }
  } catch {}
  for (const dir of new Set(dirs.filter(local))) {
    try {
      const exe = fs.realpathSync(path.join(dir, name));
      if (local(exe) && path.basename(exe).toLowerCase() === name.toLowerCase() && fs.statSync(exe).isFile()) return exe;
    } catch {}
  }
  return '';
}

async function detectEverything(runCommand = run) {
  const executable = discoverEverything(process.env, os.homedir(), 'Everything.exe');
  if (process.platform !== 'win32') return { executable, running: false };
  try {
    const args = ['/FI', 'IMAGENAME eq Everything.exe', '/FI', 'SESSION ne 0', '/FO', 'CSV', '/NH'];
    const { stdout } = await runCommand('tasklist.exe', args, { windowsHide: true, timeout: 4000 });
    return { executable, running: /^"Everything\.exe",/im.test(stdout) };
  } catch {
    return { executable, running: null };
  }
}

module.exports = { discoverEverything, detectEverything };
