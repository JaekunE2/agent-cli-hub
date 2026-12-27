'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { normalizeRoot, assertInsideRoot, checkWorkspaceVersion, SKIP_DIRS } = require('./code-workspace');

function target(root, name) {
  const item = assertInsideRoot(root, name);
  if (!item.rel || item.rel.split('/').some(part => SKIP_DIRS.has(part.toLowerCase()))) {
    throw new Error('이 경로는 변경할 수 없습니다.');
  }
  return item;
}

function createCodeOperations(dataDir) {
  function folder(root, rel) {
    const key = crypto.createHash('sha256').update(JSON.stringify([root, rel])).digest('hex');
    return path.join(dataDir, 'code-history', key);
  }

  function backup(root, rel, full) {
    const stat = fs.statSync(full, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > 2 * 1024 * 1024) return;
    const dir = folder(root, rel);
    fs.mkdirSync(dir, { recursive: true });
    const versions = fs.readdirSync(dir).sort().reverse();
    if (versions.length && fs.readFileSync(full).equals(fs.readFileSync(path.join(dir, versions[0])))) return;
    fs.copyFileSync(full, path.join(dir, `${Date.now()}-${crypto.randomUUID()}`), fs.constants.COPYFILE_EXCL);
    for (const id of versions.slice(29)) fs.rmSync(path.join(dir, id), { force: true });
  }

  function trashFolder(root) {
    let trash = path.join(dataDir, 'code-trash');
    if (path.parse(root).root.toLowerCase() !== path.parse(path.resolve(trash)).root.toLowerCase()) {
      let top = root;
      try {
        top = execFileSync('git', ['-C', root, 'rev-parse', '--show-toplevel'], {
          encoding: 'utf8', windowsHide: true, timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
      } catch {}
      if (path.resolve(top) === path.parse(path.resolve(top)).root) throw new Error('드라이브 루트에 별도 백업 경로가 필요합니다.');
      trash = path.join(path.dirname(top), '.hub-trash');
    }
    if (!fs.existsSync(trash)) fs.mkdirSync(trash, { recursive: true });
    if (!fs.lstatSync(trash).isDirectory() || fs.lstatSync(trash).isSymbolicLink()) {
      throw new Error('휴지통 경로를 사용할 수 없습니다.');
    }
    return trash;
  }

  function mutate(cwd, { action, path: name, destination, id, expectedHash, expectedMtimeMs }) {
    const root = normalizeRoot(cwd);
    const { rel, full } = target(root, name);
    if (action === 'file') fs.closeSync(fs.openSync(full, 'wx'));
    else if (action === 'folder') fs.mkdirSync(full);
    else if (action === 'rename') {
      const next = target(root, destination);
      if (fs.existsSync(next.full)) throw new Error('대상 경로가 이미 있습니다.');
      fs.renameSync(full, next.full);
      return { ok: true, path: next.rel };
    } else if (action === 'trash') {
      id = crypto.randomUUID();
      const dir = path.join(trashFolder(root), id);
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'original.json'), JSON.stringify({ root, path: rel }));
      fs.renameSync(full, path.join(dir, 'item'));
      return { ok: true, path: rel, backup: dir, id };
    } else if (action === 'untrash') {
      if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('백업 ID가 올바르지 않습니다.');
      const dir = path.join(trashFolder(root), id);
      if (!fs.lstatSync(dir).isDirectory() || fs.lstatSync(dir).isSymbolicLink()) throw new Error('백업을 열 수 없습니다.');
      const original = JSON.parse(fs.readFileSync(path.join(dir, 'original.json'), 'utf8'));
      if (original.root !== root || original.path !== rel || fs.existsSync(full)) throw new Error('원래 경로에 복구할 수 없습니다.');
      fs.renameSync(path.join(dir, 'item'), full);
      fs.rmSync(path.join(dir, 'original.json'), { force: true });
      fs.rmdirSync(dir);
    } else if (action === 'restore') {
      const snapshot = version(root, rel, id);
      const current=checkWorkspaceVersion(full,{expectedHash,expectedMtimeMs});
      const tmp = `${full}.${crypto.randomUUID()}.tmp`;
      // Saving the current version may evict the oldest selected snapshot.
      fs.copyFileSync(snapshot, tmp, fs.constants.COPYFILE_EXCL);
      try {
        backup(root,rel,full);
        checkWorkspaceVersion(full,current);
        fs.renameSync(tmp,full);
      } finally { fs.rmSync(tmp,{force:true}); }
    } else throw new Error('알 수 없는 파일 작업입니다.');
    return { ok: true, path: rel };
  }

  function version(root, rel, id) {
    if (typeof id !== 'string' || !/^\d{13}-[0-9a-f-]{36}$/.test(id)) throw new Error('백업 ID가 올바르지 않습니다.');
    return path.join(folder(root, rel), id);
  }

  function history(cwd, name, id) {
    const root = normalizeRoot(cwd);
    const { rel } = target(root, name);
    const dir = folder(root, rel);
    if (id) return { ok: true, content: fs.readFileSync(version(root, rel, id), 'utf8') };
    const ids = fs.existsSync(dir) ? fs.readdirSync(dir).sort().reverse().slice(0, 30) : [];
    return { ok: true, ids };
  }
  return { backup, mutate, history };
}

module.exports = { createCodeOperations };
