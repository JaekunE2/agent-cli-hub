'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const sha256 = (bufOrStr) => crypto.createHash('sha256').update(bufOrStr).digest('hex');

const MAX_FILE_BYTES = 1024 * 1024; // 1 MB text editor cap
const SKIP_DIRS = new Set([
  '.git', 'node_modules', '.hub-worktrees', '.hub-trash', 'target', 'dist', 'build',
  '.next', '__pycache__', '.venv', 'venv', '.idea', '.vscode', 'coverage',
]);

function normalizeRoot(cwd) {
  const raw = String(cwd || '').trim();
  if (!raw || !fs.existsSync(raw)) throw new Error('작업 폴더를 찾을 수 없습니다.');
  const st = fs.statSync(raw);
  if (!st.isDirectory()) throw new Error('작업 경로가 폴더가 아닙니다.');
  return fs.realpathSync(raw);
}

function assertInsideRoot(root, relPath = '') {
  const clean = String(relPath || '').replace(/^["']|["']$/g, '').trim();
  const resolvedRoot = path.resolve(root);
  if (!clean) return { rel: '', full: resolvedRoot };
  const full = path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(resolvedRoot, clean);
  const relative = path.relative(resolvedRoot, full);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw new Error('작업 폴더 밖의 파일에는 접근할 수 없습니다.');
  }
  const rel = path.relative(resolvedRoot, full).replace(/\\/g, '/');
  let part = resolvedRoot;
  for (const name of rel.split('/').filter(Boolean)) {
    if (name.toLowerCase() === '.hub-trash' || name.includes(':') || (process.platform === 'win32' && (
      /[ .]$/.test(name) || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)
    ))) throw new Error('Invalid workspace path');
    part = path.join(part, name);
    const st = fs.lstatSync(part, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) throw new Error('Workspace links are not supported');
  }
  return { rel, full };
}

function isProbablyBinary(buf) {
  const len = Math.min(buf.length, 4096);
  for (let i = 0; i < len; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function listTree(cwd, relDir = '') {
  const root = normalizeRoot(cwd);
  const { rel, full } = assertInsideRoot(root, relDir);
  if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) {
    throw new Error('폴더를 찾을 수 없습니다.');
  }
  const entries = fs.readdirSync(full, { withFileTypes: true });
  const dirs = [];
  const files = [];
  for (const ent of entries) {
    const name = ent.name;
    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(name)) continue;
      dirs.push({ name, path: rel ? `${rel}/${name}` : name, kind: 'dir' });
    } else if (ent.isFile()) {
      let size = 0;
      try { size = fs.statSync(path.join(full, name)).size; } catch {}
      files.push({ name, path: rel ? `${rel}/${name}` : name, kind: 'file', size });
    }
  }
  dirs.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, root, dir: rel, items: [...dirs, ...files] };
}

function readWorkspaceFile(cwd, filePath) {
  const root = normalizeRoot(cwd);
  const { rel, full } = assertInsideRoot(root, filePath);
  if (!rel) throw new Error('파일 경로를 지정하세요.');
  if (!fs.existsSync(full)) throw new Error('파일을 찾을 수 없습니다.');
  const st = fs.statSync(full);
  if (!st.isFile()) throw new Error('일반 파일만 열 수 있습니다.');
  if (st.size > MAX_FILE_BYTES) {
    throw new Error(`파일이 너무 큽니다 (${Math.round(st.size / 1024)}KB > 1024KB).`);
  }
  const buf = fs.readFileSync(full);
  if (isProbablyBinary(buf)) {
    throw new Error('바이너리 파일은 코드 편집기에서 열 수 없습니다.');
  }
  const content = buf.toString('utf8');
  return {
    ok: true,
    root,
    path: rel,
    abs: full,
    content,
    hash: sha256(buf),
    size: st.size,
    mtimeMs: Math.round(st.mtimeMs),
    lineCount: content ? content.split(/\r?\n/).length : 0,
  };
}

function checkWorkspaceVersion(full, {expectedHash,expectedMtimeMs,expectedMissing,force}={}) {
  const stat=fs.statSync(full,{throwIfNoEntry:false});
  if (stat && !stat.isFile()) throw new Error('일반 파일만 열 수 있습니다.');
  if (stat?.size>MAX_FILE_BYTES*2) throw new Error('저장 가능한 최대 크기(2MB)를 초과했습니다.');
  const hash=stat && sha256(fs.readFileSync(full));
  if (!force) {
    if (!stat && (expectedHash || expectedMtimeMs)) {
      throw Object.assign(new Error('파일이 외부에서 삭제되었습니다. 새로고침 후 확인하거나 강제 저장하세요.'),
        {conflict:true,missing:true});
    }
    const changed=expectedHash ? hash!==expectedHash :
      expectedMtimeMs && Math.round(stat.mtimeMs)!==Math.round(Number(expectedMtimeMs));
    if ((expectedMissing && stat) || changed) {
      throw Object.assign(new Error('파일이 외부에서 변경되었습니다. 새로고침 후 확인하거나 강제 저장하세요.'),
        {conflict:true,currentHash:hash});
    }
  }
  return stat ? {expectedHash:hash} : {expectedMissing:true};
}

async function writeWorkspaceFile(cwd, filePath, content, options = {}) {
  const root = normalizeRoot(cwd);
  const { rel, full } = assertInsideRoot(root, filePath);
  if (!rel) throw new Error('파일 경로를 지정하세요.');
  if (typeof content !== 'string') throw new Error('저장할 내용이 문자열이 아닙니다.');
  if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES * 2) {
    throw new Error('저장 가능한 최대 크기(2MB)를 초과했습니다.');
  }
  const version=checkWorkspaceVersion(full,options);
  if (typeof options.beforeWrite==='function') {
    await options.beforeWrite({root,rel,full});
    assertInsideRoot(root,rel);
  }
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const tmp = `${full}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp,content,{encoding:'utf8',flag:'wx'});
    // The original can change while the temporary file is written.
    assertInsideRoot(root,rel);
    checkWorkspaceVersion(full,version);
    fs.renameSync(tmp,full);
  } catch (err) {
    if (err.code!=='EEXIST') fs.rmSync(tmp,{force:true});
    throw err;
  }
  const st = fs.statSync(full);
  return {
    ok: true,
    root,
    path: rel,
    hash: sha256(Buffer.from(content, 'utf8')),
    size: st.size,
    mtimeMs: Math.round(st.mtimeMs),
    lineCount: content ? content.split(/\r?\n/).length : 0,
  };
}

async function searchWorkspaceCode(cwd, query, { regex = false, caseSensitive = false, maxResults = 80, allowPath, matchFile, signal } = {}) {
  const root = normalizeRoot(cwd);
  const q = String(query || '').trim();
  if (!q) return { ok: true, root, query: '', matches: [], truncated: false };
  const cap = Math.min(200, Math.max(10, Number(maxResults) || 80));

  let matcher = null;
  if (regex) {
    try { matcher = new RegExp(q, caseSensitive ? '' : 'i'); }
    catch (e) { throw new Error(`정규식 오류: ${e.message}`); }
  }
  const needle = caseSensitive ? q : q.toLowerCase();
  let scannedBytes = 0;
  const scanSingleFile = async (full, relFile, matches) => {
    let st;
    try { st = await fs.promises.lstat(full); } catch { return false; }
    if (!st.isFile() || st.size === 0 || st.size > 512 * 1024) return false;
    if ((scannedBytes += st.size) > 32 * 1024 * 1024) return true;
    let buf;
    try { buf = await fs.promises.readFile(full,{signal}); } catch { signal?.throwIfAborted(); return false; }
    if (isProbablyBinary(buf)) return false;
    const lines = buf.toString('utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const hit = regex ? matcher.test(lines[i]) : (caseSensitive ? lines[i].includes(needle) : lines[i].toLowerCase().includes(needle));
      if (hit) {
        if (matches.length >= cap) return true;
        matches.push({ file: relFile, line: i + 1, text: lines[i].slice(0, 260) });
      }
    }
    return false;
  };

  // Fast path: git grep for tracked files + untracked non-ignored files scan
  let isGitRepo = false;
  const gitMatches = [];
  let gitTruncated = false;
  const exclusions = [...SKIP_DIRS].map(dir => ':(exclude,icase,glob)**/' + dir + '/**');
  if (!allowPath) try {
    const args = ['grep', '-z', '-n', '-I', '--no-color', ...(caseSensitive ? [] : ['-i']), ...(regex ? ['-E'] : ['-F']), '-e', q, '--', '.', ...exclusions];
    const { stdout } = await execFileAsync('git', args, {
      cwd: root,
      signal, timeout: 8000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    });
    isGitRepo = true;
    for (const m of stdout.matchAll(/([^\0]+)\0(\d+)\0([^\n]*)\n/g)) {
      if (matchFile && !matchFile(m[1])) continue;
      if (gitMatches.length >= cap) { gitTruncated = true; break; }
      gitMatches.push({ file: m[1], line: Number(m[2]), text: m[3].slice(0, 260) });
    }
  } catch (e) {
    signal?.throwIfAborted();
    // git grep returns exit code 1 when there are 0 matches inside a valid git repo
    if (e && e.code === 1 && !String(e.stderr || '').trim()) {
      isGitRepo = true;
    }
  }

  if (isGitRepo) {
    if (!gitTruncated) {
      try {
        const { stdout: untrackedRaw } = await execFileAsync('git', ['ls-files', '--others', '--exclude-standard', '-z', '--', '.', ...exclusions], {
          cwd: root,
          signal, timeout: 5000,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
        });
        let visited = 0;
        for (const relFile of untrackedRaw.split('\0').filter(Boolean)) {
          signal?.throwIfAborted();
          if (gitTruncated) break;
          if (relFile.split('/').some(part => SKIP_DIRS.has(part.toLowerCase()))) continue;
          if (matchFile && !matchFile(relFile)) continue;
          if (++visited > 1500) { gitTruncated = true; break; }
          if (visited % 50 === 0) await new Promise(resolve => setImmediate(resolve));
          const full = path.resolve(root, relFile);
          if (await scanSingleFile(full, relFile.replace(/\\/g, '/'), gitMatches)) {
            gitTruncated = true;
            break;
          }
        }
      } catch { signal?.throwIfAborted(); gitTruncated = true; }
    }
    return { ok: true, root, query: q, matches: gitMatches, truncated: gitTruncated, engine: 'git-grep' };
  }

  // Fallback for non-Git folders: bounded recursive Node scan
  const matches = [];
  let truncated = false;
  let visited = 0;

  const walk = async (dir, relBase) => {
    if (truncated || visited > 1500) return;
    let ents;
    try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of ents) {
      signal?.throwIfAborted();
      if (truncated || visited > 1500) return;
      const relative = relBase ? `${relBase}/${ent.name}` : ent.name;
      if (allowPath && !allowPath(relative)) continue;
      if (ent.isDirectory()) {
        if (!SKIP_DIRS.has(ent.name.toLowerCase())) await walk(path.join(dir, ent.name), relative);
      } else if (ent.isFile()) {
        visited++;
        if (matchFile && !matchFile(relative)) continue;
        const full = path.join(dir, ent.name);
        if (await scanSingleFile(full, relative, matches)) { truncated = true; return; }
      }
    }
  };
  await walk(root, '');
  signal?.throwIfAborted();
  return { ok: true, root, query: q, matches, truncated: truncated || visited > 1500, engine: 'fs-scan' };
}

module.exports = {
  normalizeRoot,
  SKIP_DIRS,
  listTree,
  readWorkspaceFile,
  checkWorkspaceVersion,
  writeWorkspaceFile,
  searchWorkspaceCode,
  assertInsideRoot,
};
