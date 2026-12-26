'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const run = require('node:util').promisify(execFile);

async function candidates(preferred) {
  if (preferred && preferred !== 'python') return [preferred];
  const names = ['python', 'python3'];
  if (process.platform !== 'win32') return names;
  if (process.env.LOCALAPPDATA) {
    const root = path.join(process.env.LOCALAPPDATA, 'Programs', 'Python');
    const dirs = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const dir of dirs.filter(d => d.isDirectory() && /^Python3\d+$/.test(d.name))
      .sort((a, b) => Number(b.name.slice(6)) - Number(a.name.slice(6)))) {
      names.push(path.join(root, dir.name, 'python.exe'));
    }
  }
  names.push('py');
  return names;
}

async function discover(preferred) {
  let found = false;
  for (const exe of await candidates(preferred)) {
    try {
      await run(exe, ['-B', '-c', 'from paramiko import SSHClient'], {
        cwd: __dirname, windowsHide: true, timeout: 5000,
      });
      return exe;
    } catch (error) {
      if (error.code !== 'ENOENT') found = true;
    }
  }
  throw new Error(found
    ? 'SSH용 Python에서 paramiko를 불러오지 못했습니다. CCD_PYTHON 또는 config.json의 python 설정을 확인하세요.'
    : 'SSH용 Python을 찾지 못했습니다. CCD_PYTHON 또는 config.json의 python 설정을 확인하세요.');
}

// Share one asynchronous import check across all password-based SSH connections.
let cached;
module.exports = function sshPython(config = {}) {
  const preferred = process.env.CCD_PYTHON || config.python || 'python';
  if (cached?.preferred !== preferred || cached.until <= Date.now()) {
    const entry = { preferred, until: Date.now() + 300000, promise: discover(preferred) };
    entry.promise.catch(() => { entry.until = Date.now() + 15000; });
    cached = entry;
  }
  return cached.promise;
};

// Debugging needs Python itself, without importing SSH dependencies.
module.exports.debugPython = async () => {
  for (const exe of await candidates(process.env.CCD_PYTHON)) {
    if (path.isAbsolute(exe) && (await fs.stat(exe).catch(()=>null))?.isFile()) return exe;
  }
  return 'python';
};
