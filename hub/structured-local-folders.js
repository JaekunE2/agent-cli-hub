'use strict';

const fs = require('node:fs');
const path = require('node:path');

function normalizeLocalFolders(values, primary) {
  if (!Array.isArray(values) || values.length > 8) throw new Error('추가 작업 폴더는 최대 8개입니다.');
  const roots = new Set([primary]);
  for (const value of values) {
    if (typeof value !== 'string' || value.length > 1024 || !path.isAbsolute(value.trim())) {
      throw new Error('추가 작업 폴더는 절대 경로로 지정하세요.');
    }
    let resolved;
    try {
      resolved = fs.realpathSync(value.trim());
      if (!fs.statSync(resolved).isDirectory()) throw new Error('not a directory');
    } catch { throw new Error('추가 작업 폴더가 존재하는지 확인하세요.'); }
    roots.add(resolved);
  }
  return [...roots].slice(1);
}

function assertLocalPath(value) {
  if (!path.isAbsolute(value) || /[\x00-\x1f]/.test(value)) throw new Error('Path is unavailable');
  if (process.platform === 'win32') {
    if (!/^[a-z]:[\\/]/i.test(value) || value.slice(2).includes(':') ||
        value.slice(3).split(/[\\/]/).some(part => /[ .]$/.test(part) ||
          /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part))) {
      throw new Error('Path is unavailable: use a local drive path');
    }
  }
  return value;
}

function workspaceDirectory(roots, value, fullFolderAccess = false) {
  const base = roots[0];
  if (value == null || value === '') return base;
  if (typeof value !== 'string' || /[\x00-\x1f]/.test(value)) throw new Error('Path is unavailable');
  let resolved;
  const candidate = path.resolve(base, value);
  if (fullFolderAccess) assertLocalPath(candidate);
  try {
    resolved = fs.realpathSync(candidate);
    if (!fs.statSync(resolved).isDirectory()) throw new Error('not a directory');
  } catch { throw Object.assign(new Error('Working directory does not exist'), { code: 'TOOL_NOT_FOUND' }); }
  if (fullFolderAccess) return assertLocalPath(resolved);
  if (!roots.some(root => {
    const relative = path.relative(root, resolved);
    return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
  })) throw new Error('path outside the workspace: ' + resolved);
  return resolved;
}

module.exports = { normalizeLocalFolders, workspaceDirectory, assertLocalPath };
