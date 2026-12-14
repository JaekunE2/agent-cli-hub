'use strict';
// Codex hook wrapper: runs the impeccable launcher when present and never fails the turn.
// Hook problems must not surface as "Hook failed" or block the chat result.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = process.env.CLAUDE_PROJECT_DIR || path.resolve(__dirname, '..', '..');
const dir = path.join(root, '.claude', 'skills', 'impeccable', 'scripts');
const win = process.platform === 'win32';
const launcher = path.join(dir, win ? 'impeccable.cmd' : 'impeccable');

try {
  if (fs.existsSync(launcher)) {
    let input = '';
    try { input = fs.readFileSync(0); } catch { /* no stdin */ }
    const r = spawnSync(launcher, ['hook'], {
      input, cwd: root, shell: win, timeout: 25000, windowsHide: true, encoding: 'utf8',
    });
    // Forward hook output only when the launcher succeeded; swallow failures.
    if (r.status === 0 && r.stdout) process.stdout.write(r.stdout);
  }
} catch { /* ignore */ }
process.exit(0);
