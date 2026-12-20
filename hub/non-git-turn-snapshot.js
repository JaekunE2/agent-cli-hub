'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { normalizeRoot, assertInsideRoot, SKIP_DIRS } = require('./code-workspace');

function isGitWorkspace(cwd) {
  if (process.env.GIT_DIR) return true;
  let dir;
  try { dir = fs.realpathSync.native(cwd); }
  catch { return true; } // Let Git report inaccessible workspaces.
  for (;;) {
    if (fs.existsSync(path.join(dir, '.git'))) return true;
    const parent = path.dirname(dir);
    if (dir === parent) return false;
    dir = parent;
  }
}

async function snapshotTurn(cwd, backup) {
  const root = normalizeRoot(cwd);
  const dirs = [''];
  let visited = 0;
  let savedBytes = 0;
  while (dirs.length && visited < 1500 && savedBytes < 16 * 1024 * 1024) {
    const dir = dirs.pop();
    const entries = await fs.promises.readdir(path.join(root, dir), { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (++visited > 1500 || savedBytes >= 16 * 1024 * 1024) break;
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name.toLowerCase())) continue;
      const name = dir ? `${dir}/${entry.name}` : entry.name;
      const full = path.join(root, name);
      if (entry.isDirectory()) {
        if (fs.existsSync(path.join(full, '.git'))) continue;
        dirs.push(name);
      }
      if (!entry.isFile() || !/\.(?:[cm]?[jt]sx?|[ch](?:pp|xx)?|css|html?|java|cs|rs|go|py|rb|md|txt|json|ya?ml|toml|sql|ps1|sh)$/i.test(entry.name)) continue;
      const stat = await fs.promises.lstat(full).catch(() => null);
      if (!stat?.isFile() || stat.size > 256 * 1024 || savedBytes + stat.size > 16 * 1024 * 1024) continue;
      const item = assertInsideRoot(root, name);
      backup(root, item.rel, item.full);
      savedBytes += stat.size;
    }
  }
}

module.exports = { snapshotTurn, isGitWorkspace };
