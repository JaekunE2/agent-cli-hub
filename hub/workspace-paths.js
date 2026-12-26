'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const windows = process.platform === 'win32';

class WorkspaceError extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}

const invalidPath = () => new WorkspaceError(400, 'INVALID_FOLDER', 'Expected an existing absolute local directory');
const key = (name) => windows ? name.toLowerCase() : name;
const sameFolder = (a, b) => !!a && !!b && a.key === b.key && a.identity === b.identity;

function localPath(value) {
  if (typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value)) throw invalidPath();
  if (windows) {
    if (!/^[a-z]:[\\/]/i.test(value) || /[:<>"|?*]/.test(value.slice(2))) throw invalidPath();
    const parts = value.slice(3).split(/[\\/]/).filter(Boolean);
    if (parts.some((part) => (part !== '.' && part !== '..' && /[. ]$/.test(part))
      || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part))) throw invalidPath();
  } else if (!path.isAbsolute(value)) throw invalidPath();
  return path.resolve(value);
}

let fixedDrives, discovery, discoveredAt = 0;
const FIXED_DRIVES_TTL_MS = 10 * 60_000;

async function loadDrives() {
  const command = "[IO.DriveInfo]::GetDrives() | Where-Object DriveType -eq Fixed | ForEach-Object Name";
  try {
    const { stdout } = await execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command],
      { windowsHide: true, timeout: 12000 });
    const drives = new Set(stdout.split(/\s+/).filter(Boolean).map(key));
    if (drives.size) {
      fixedDrives = drives;
      discoveredAt = Date.now();
    }
    return drives;
  } catch (err) {
    if (!fixedDrives) throw err;
    return fixedDrives;
  }
}

function getDrives() {
  if (fixedDrives && Date.now() - discoveredAt < FIXED_DRIVES_TTL_MS) return fixedDrives;
  return discovery ??= loadDrives().finally(() => { discovery = null; });
}

async function folderInspector({ displayOnly = false } = {}) {
  const fixed = windows ? await getDrives() : null;

  // Only list rendering may reuse identities. Launch and input must see a moved directory immediately.
  const INSPECT_TTL_MS = 2000;
  const memo = displayOnly ? new Map() : null;
  function inspect(value) {
    if (!memo) return inspectNow(value);
    const k = typeof value === 'string' ? key(value) : null;
    const hit = k && memo.get(k);
    if (hit && Date.now() - hit.at < INSPECT_TTL_MS) { if (hit.err) throw hit.err; return { ...hit.value }; }
    if (memo.size >= 5000) memo.clear();
    try {
      const v = inspectNow(value);
      if (k) memo.set(k, { at: Date.now(), value: v });
      return { ...v };
    } catch (err) {
      if (k && err instanceof WorkspaceError) memo.set(k, { at: Date.now(), err });
      throw err;
    }
  }
  function inspectNow(value) {
    const source = localPath(value);
    if (windows && !fixed.has(key(path.parse(source).root))) throw invalidPath();
    try {
      const target = localPath(fs.realpathSync.native(source));
      const root = path.parse(target).root;
      if (windows && !fixed.has(key(root))) throw invalidPath();
      const stat = fs.statSync(target, { bigint: true });
      if (!stat.isDirectory() || !stat.ino || (windows && stat.dev !== fs.statSync(root, { bigint: true }).dev)) throw invalidPath();
      return { source, path: target, key: key(target), identity: `${stat.dev}:${stat.ino}` };
    } catch (err) {
      if (err instanceof WorkspaceError) throw err;
      if (['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'ELOOP'].includes(err.code)) throw invalidPath();
      throw err;
    }
  }

  function current(binding) {
    try {
      const actual = inspect(binding.source);
      return sameFolder(actual, binding) ? actual : null;
    } catch (err) {
      if (err instanceof WorkspaceError) return null;
      throw err;
    }
  }

  return { inspect, current };
}

module.exports = { folderInspector, sameFolder, WorkspaceError };
