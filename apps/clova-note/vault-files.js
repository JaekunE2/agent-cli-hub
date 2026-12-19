'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const exec = promisify(execFile);

async function openVaultFolder(folder) {
  fs.mkdirSync(folder, { recursive: true });
  if (process.platform !== 'win32') throw new Error('폴더 열기는 Hub가 실행 중인 Windows PC에서 지원됩니다.');
  await exec('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    '$ErrorActionPreference="Stop"; Start-Process -FilePath $env:CLOVA_OPEN_FOLDER',
  ], { windowsHide: true, timeout: 10000, env: { ...process.env, CLOVA_OPEN_FOLDER: folder } });
}

function trashVaultNote(file, companions) {
  const root = path.dirname(file);
  const trash = path.join(root, '.clova-trash');
  const sources = [...companions, file].filter(name => {
    if (path.dirname(name) !== root) throw new Error('Vault 밖의 파일을 이동할 수 없습니다.');
    const stat = fs.lstatSync(name, { throwIfNoEntry: false });
    if (!stat && name !== file) return false;
    if (!stat?.isFile()) throw new Error('이동할 Vault 파일을 찾지 못했습니다.');
    return true;
  });
  if (!fs.existsSync(trash)) fs.mkdirSync(trash);
  if (!fs.lstatSync(trash).isDirectory()) throw new Error('Vault 휴지통 경로를 확인하세요.');
  const dest = fs.mkdtempSync(path.join(trash, 'note-'));
  const moved = [];
  try {
    for (const source of sources) {
      const target = path.join(dest, path.basename(source));
      fs.renameSync(source, target);
      moved.push({ source, target });
    }
  } catch (err) {
    for (const { source, target } of moved.reverse()) {
      if (fs.existsSync(source)) throw new Error('파일 이동을 복구하지 못했습니다. Vault 휴지통을 확인하세요.');
      try { fs.renameSync(target, source); }
      catch { throw new Error('파일 이동을 복구하지 못했습니다. Vault 휴지통을 확인하세요.'); }
    }
    fs.rmdirSync(dest);
    throw err;
  }
  return dest;
}

module.exports = { openVaultFolder, trashVaultNote };
