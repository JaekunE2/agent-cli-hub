'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);

async function handoffChanges(cwd) {
  try {
    const { stdout } = await run('git', ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--untracked-files=all'], {
      cwd, windowsHide: true, timeout: 2500, maxBuffer: 1024 * 1024,
    });
    const entries = stdout.split('\0').filter(Boolean);
    const result = [];
    for (let i = 0; i < entries.length && result.length < 30; i++) {
      const status = entries[i].slice(0, 2);
      const file = entries[i].slice(3);
      const prior = /[RC]/.test(status) ? entries[++i] : '';
      if (!file || /(^|[\\/])(?:\.env(?:[./\\]|$)|\.codex(?:[\\/]|$)|\.claude(?:[\\/]|$))/i.test(file)) continue;
      result.push(status + ' ' + JSON.stringify(file) + (prior ? ' ← ' + JSON.stringify(prior) : ''));
    }
    return result;
  } catch { return null; }
}

module.exports = { handoffChanges };
