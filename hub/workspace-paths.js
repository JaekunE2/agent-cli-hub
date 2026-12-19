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

let _cachedFixedDrives = null;
let _cachedFixedDrivesAt = 0;
const FIXED_DRIVES_TTL_MS = 10 * 60_000;

async function folderInspector() {
  const fixed = new Set();
  if (windows) {
    if (_cachedFixedDrives && Date.now() - _cachedFixedDrivesAt < FIXED_DRIVES_TTL_MS) {
      for (const d of _cachedFixedDrives) fixed.add(d);
    } else {
      const command = "[IO.DriveInfo]::GetDrives() | Where-Object DriveType -eq Fixed | ForEach-Object Name";
      try {
        const { stdout } = await execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command],
          { windowsHide: true, timeout: 12000 });
        for (const root of stdout.split(/\s+/)) if (root) fixed.add(key(root));
        if (fixed.size) {
          _cachedFixedDrives = [...fixed];
          _cachedFixedDrivesAt = Date.now();
        }
      } catch (err) {
        if (_cachedFixedDrives) {
          for (const d of _cachedFixedDrives) fixed.add(d);
        } else {
          throw err;
        }
      }
    }
  }

  // The overview resolves every session's folder (and each ancestor for trust rules) several times per poll:
  // realpath + two bigint stats each time kept the event loop busy for ~0.4 s per overview and made
  // terminal output arrive in bursts. Answers are reused for a moment (INSPECT_TTL_MS); errors too.
  const INSPECT_TTL_MS = 2000;
  const memo = new Map();
  function inspect(value) {
    const k = typeof value === 'string' ? key(value) : null;
    const hit = k && memo.get(k);
    if (hit && Date.now() - hit.at < INSPECT_TTL_MS) { if (hit.err) throw hit.err; return { ...hit.value }; }
    try {
      const v = inspectNow(value);
      if (k) { if (memo.size > 5000) memo.clear(); memo.set(k, { at: Date.now(), value: v }); }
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
