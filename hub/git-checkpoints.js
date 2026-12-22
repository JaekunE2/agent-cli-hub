'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const MAX_CHECKPOINTS_PER_REPO = 30;
const AUTO_DEDUPE_MS = 4000;
const inFlightByRepo = new Map();
const lastAutoAtByRepo = new Map();

function gitExec(cwd, args, { env, timeout = 12000 } = {}) {
  return execFileAsync('git', args, {
    cwd,
    timeout,
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
    env: env ? { ...process.env, ...env } : process.env,
  }).then((r) => r.stdout);
}

async function resolveRepoRoot(cwd) {
  if (!cwd || !fs.existsSync(cwd)) throw new Error('작업 폴더를 찾을 수 없습니다.');
  if (!require('./non-git-turn-snapshot').isGitWorkspace(cwd)) throw new Error('Git 저장소가 아닙니다.');
  try {
    const out = await gitExec(cwd, ['rev-parse', '--show-toplevel'], { timeout: 5000 });
    return path.resolve(out.trim());
  } catch {
    throw new Error('Git 저장소가 아닙니다.');
  }
}

function repoKey(topLevel) {
  return path.resolve(topLevel).toLowerCase();
}

function assertSafeRelPath(topLevel, relPath) {
  const clean = String(relPath || '').replace(/^["']|["']$/g, '').trim();
  if (!clean || path.isAbsolute(clean)) throw new Error('잘못된 파일 경로입니다.');
  const root = path.resolve(topLevel);
  const full = path.resolve(root, clean);
  if (full !== root && !full.startsWith(root + path.sep)) {
    throw new Error('저장소 밖의 경로는 수정할 수 없습니다.');
  }
  return { clean, full };
}

function createStore(dataDir) {
  const storePath = path.join(dataDir || path.join(__dirname, 'data'), 'git-checkpoints.json');
  function load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : { repos: {} };
    } catch {
      return { repos: {} };
    }
  }
  function save(data) {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    const tmp = `${storePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, storePath);
  }
  return { load, save, storePath };
}

function createGitCheckpoints({ dataDir } = {}) {
  const store = createStore(dataDir);

  async function listCheckpoints(cwd, { resolved = false } = {}) {
    const root = resolved ? path.resolve(cwd) : await resolveRepoRoot(cwd);
    const data = store.load();
    const list = Array.isArray(data.repos?.[repoKey(root)]) ? data.repos[repoKey(root)] : [];
    return { ok: true, root, checkpoints: list };
  }

  async function createCheckpoint(cwd, { label = '', source = 'manual', termId = '', sessionId = '', msgIndex = null, dedupe = false, distinct = false } = {}) {
    const root = await resolveRepoRoot(cwd);
    const key = repoKey(root);
    const now = Date.now();
    if (dedupe && now - (lastAutoAtByRepo.get(key) || 0) < AUTO_DEDUPE_MS) {
      return { ok: true, skipped: true, reason: 'dedupe' };
    }
    while (inFlightByRepo.has(key)) {
      const pending = inFlightByRepo.get(key);
      if (!distinct && !pending.distinct) return pending.task;
      await pending.task.catch(() => {});
    }

    const task = (async () => {
      const id = `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
      const tmpIndex = path.join(os.tmpdir(), `ach-git-idx-${process.pid}-${id}`);
      const env = { GIT_INDEX_FILE: tmpIndex };
      try {
        let headSha = '';
        let branch = '';
        try { headSha = (await gitExec(root, ['rev-parse', '--verify', 'HEAD'])).trim(); } catch {}
        try { branch = (await gitExec(root, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim(); } catch {}

        // Seed temporary index from HEAD (if any) without touching the user's real .git/index
        if (headSha) {
          await gitExec(root, ['read-tree', headSha], { env });
        }
        await gitExec(root, ['add', '-A'], { env });
        const treeSha = (await gitExec(root, ['write-tree'], { env })).trim();

        const statusRaw = await gitExec(root, ['status', '--porcelain=v1']).catch(() => '');
        const dirtyCount = statusRaw ? statusRaw.split(/\r?\n/).filter(Boolean).length : 0;

        // Deduplicate against latest checkpoint with identical treeSha + headSha when auto-capturing
        const data = store.load();
        data.repos ||= {};
        const existing = Array.isArray(data.repos[key]) ? data.repos[key] : [];
        if (dedupe && existing[0] && existing[0].treeSha === treeSha && existing[0].headSha === headSha) {
          lastAutoAtByRepo.set(key, Date.now());
          return { ok: true, skipped: true, reason: 'unchanged', checkpoint: existing[0] };
        }

        const commitArgs = ['commit-tree', treeSha, ...(headSha ? ['-p', headSha] : []), '-m', `hub-checkpoint: ${label || source}`];
        const commitEnv = {
          ...env,
          GIT_AUTHOR_NAME: 'Agent CLI Hub',
          GIT_AUTHOR_EMAIL: 'hub@localhost',
          GIT_COMMITTER_NAME: 'Agent CLI Hub',
          GIT_COMMITTER_EMAIL: 'hub@localhost',
        };
        const commitSha = (await gitExec(root, commitArgs, { env: commitEnv })).trim();
        const ref = `refs/hub-checkpoints/${id}`;
        await gitExec(root, ['update-ref', ref, commitSha]);

        const record = {
          id,
          ref,
          treeSha,
          commitSha,
          headSha,
          branch,
          dirtyCount,
          source,
          termId: termId ? String(termId) : '',
          sessionId: sessionId ? String(sessionId) : '',
          msgIndex: Number.isInteger(msgIndex) && msgIndex >= 0 ? msgIndex : null,
          label: String(label || (source === 'backup' ? '복원 전 자동 백업' : source === 'turn' ? '턴 시작 스냅샷' : '수동 체크포인트')).slice(0, 120),
          createdAt: Date.now(),
        };

        const next = [record, ...existing];
        const pruned = next.slice(MAX_CHECKPOINTS_PER_REPO);
        data.repos[key] = next.slice(0, MAX_CHECKPOINTS_PER_REPO);
        store.save(data);
        for (const old of pruned) {
          if (old?.ref) await gitExec(root, ['update-ref', '-d', old.ref]).catch(() => {});
        }
        if (dedupe) lastAutoAtByRepo.set(key, Date.now());
        return { ok: true, root, checkpoint: record };
      } finally {
        try { fs.unlinkSync(tmpIndex); } catch {}
      }
    })();

    inFlightByRepo.set(key, { task, distinct });
    try { return await task; } finally { inFlightByRepo.delete(key); }
  }

  async function compareCheckpoints(cwd, before, after) {
    const { root, checkpoints } = await listCheckpoints(cwd).catch(() => ({}));
    const trees = [before, after].map(id => checkpoints?.find(row => row.id === id)?.treeSha);
    if (trees.some(sha => !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha))) return null;
    const gitDiff = (...flags) => gitExec(root, ['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff',
      '--no-textconv', '--no-renames', ...flags, ...trees, '--']);
    const names = await gitDiff('--name-only', '-z');
    return { files: names.split('\0').filter(Boolean), diff: names ? await gitDiff() : '' };
  }

  async function restoreCheckpoint(cwd, checkpointId) {
    const root = await resolveRepoRoot(cwd);
    const data = store.load();
    const list = Array.isArray(data.repos?.[repoKey(root)]) ? data.repos[repoKey(root)] : [];
    const target = list.find((c) => c.id === checkpointId);
    if (!target) throw new Error('체크포인트를 찾을 수 없습니다.');

    // Verify tree object still exists in Git
    await gitExec(root, ['cat-file', '-e', `${target.treeSha}^{tree}`]).catch(() => {
      throw new Error('체크포인트 스냅샷이 만료되었거나 찾을 수 없습니다.');
    });

    // Always capture an automatic safety backup of current state before restoring
    const backup = await createCheckpoint(root, { label: `복원 전 자동 백업 (${target.label})`, source: 'backup' });

    // List files in the target checkpoint tree
    const targetFilesRaw = await gitExec(root, ['ls-tree', '-r', '-z', '--name-only', target.treeSha]);
    const targetFiles = new Set(targetFilesRaw.split('\0').filter(Boolean));

    // List current tracked + untracked (non-ignored) files
    const currentTrackedRaw = await gitExec(root, ['ls-files', '-z']).catch(() => '');
    const currentUntrackedRaw = await gitExec(root, ['ls-files', '-z', '--others', '--exclude-standard']).catch(() => '');
    const currentFiles = new Set([
      ...currentTrackedRaw.split('\0').filter(Boolean),
      ...currentUntrackedRaw.split('\0').filter(Boolean),
    ]);

    // Remove files that exist now (tracked or non-ignored untracked) but did NOT exist in target checkpoint
    const removed = [];
    for (const rel of currentFiles) {
      if (targetFiles.has(rel)) continue;
      const { full } = assertSafeRelPath(root, rel);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          fs.unlinkSync(full);
          removed.push(rel);
        }
      } catch {}
    }

    // Restore all files from target tree into working tree (without moving HEAD branch)
    if (targetFiles.size > 0) {
      await gitExec(root, ['checkout', target.treeSha, '--', '.']);
    }
    // Reset index back to HEAD so staged view matches working diff cleanly
    await gitExec(root, ['reset', '--mixed', 'HEAD']).catch(() => {});

    return {
      ok: true,
      root,
      restored: target,
      backup: backup.checkpoint || null,
      removedCount: removed.length,
    };
  }

  async function stageFile(cwd, relPath, { all = false } = {}) {
    const root = await resolveRepoRoot(cwd);
    if (all) {
      await gitExec(root, ['add', '-A']);
      return { ok: true, root, all: true };
    }
    const { clean } = assertSafeRelPath(root, relPath);
    await gitExec(root, ['add', '--', clean]);
    return { ok: true, root, file: clean };
  }

  async function unstageFile(cwd, relPath) {
    const root = await resolveRepoRoot(cwd);
    const { clean } = assertSafeRelPath(root, relPath);
    await gitExec(root, ['restore', '--staged', '--', clean]).catch(() => gitExec(root, ['reset', 'HEAD', '--', clean]));
    return { ok: true, root, file: clean };
  }

  async function revertFile(cwd, relPath, { untracked = false } = {}) {
    const root = await resolveRepoRoot(cwd);
    const { clean, full } = assertSafeRelPath(root, relPath);
    // Create a safety backup checkpoint before discarding any file change
    const backup = await createCheckpoint(root, { label: `파일 되돌리기 전 백업 (${path.basename(clean)})`, source: 'backup' });
    if (untracked) {
      if (fs.existsSync(full)) {
        const st = fs.lstatSync(full);
        if (st.isDirectory()) fs.rmSync(full, { recursive: true, force: true });
        else fs.unlinkSync(full);
      }
      return { ok: true, root, file: clean, untracked: true, backup: backup.checkpoint || null };
    }
    await gitExec(root, ['checkout', 'HEAD', '--', clean]);
    return { ok: true, root, file: clean, untracked: false, backup: backup.checkpoint || null };
  }

  // Each call spawns ~2 git processes per worktree, and on Windows spawn blocks the Hub's event loop.
  // Share in-flight calls and cache briefly so repeated panel refreshes don't flood the server.
  const worktreeCache = new Map();
  const WORKTREE_CACHE_MS = 20_000;
  function inspectWorktrees(cwd, opts = {}) {
    const key = `${path.resolve(cwd || '').toLowerCase()}|${(opts.activeCwds || []).join(';').toLowerCase()}|${(opts.referencedNames || []).join(';').toLowerCase()}`;
    const hit = worktreeCache.get(key);
    if (hit && (hit.promise || Date.now() - hit.at < WORKTREE_CACHE_MS)) return hit.promise || Promise.resolve(hit.value);
    const promise = inspectWorktreesUncached(cwd, opts).then(
      (value) => { worktreeCache.set(key, { at: Date.now(), value }); return value; },
      (err) => { worktreeCache.delete(key); throw err; },
    );
    worktreeCache.set(key, { promise, at: Date.now() });
    return promise;
  }

  async function inspectWorktreesUncached(cwd, { activeCwds = [], referencedNames = [] } = {}) {
    const root = await resolveRepoRoot(cwd);
    const raw = await gitExec(root, ['worktree', 'list', '--porcelain', '-z']);
    const activeSet = new Set(activeCwds.filter(Boolean).map((p) => path.resolve(p).toLowerCase()));
    const refSet = new Set(referencedNames.filter(Boolean).map((s) => String(s).toLowerCase()));

    const entries = [];
    let cur = null;
    for (const line of raw.split('\0')) {
      if (!line) {
        if (cur) { entries.push(cur); cur = null; }
        continue;
      }
      if (line.startsWith('worktree ')) cur = { path: path.resolve(line.slice(9)), branch: '', head: '', prunable: false, locked: false };
      else if (cur && line.startsWith('HEAD ')) cur.head = line.slice(5).trim();
      else if (cur && line.startsWith('branch ')) cur.branch = line.slice(7).trim().replace(/^refs\/heads\//, '');
      else if (cur && line.startsWith('prunable')) cur.prunable = true;
      else if (cur && line.startsWith('locked')) cur.locked = true;
    }
    if (cur) entries.push(cur);

    const mainRootLower = entries[0]?.path ? entries[0].path.toLowerCase() : root.toLowerCase();
    const inspectOne = async (wt) => {
      const wtLower = wt.path.toLowerCase();
      const isMain = wtLower === mainRootLower;
      const exists = fs.existsSync(wt.path);
      const contains = value => value === wtLower || value.startsWith(wtLower + path.sep);
      const hasActiveTerm = [...activeSet].some(contains);
      const baseName = path.basename(wt.path).toLowerCase();
      const inProjects = refSet.has(baseName) || [...refSet].some(contains);

      let unknown = false;
      let dirtyCount = 0;
      let aheadCount = 0;
      if (!isMain && exists && !wt.prunable) {
        const [st, ah] = await Promise.all([
          gitExec(wt.path, ['status', '--porcelain=v1', '--untracked-files=normal'], { timeout: 5000 }).catch(() => null),
          wt.head ? gitExec(root, ['rev-list', '--count', `HEAD..${wt.head}`], { timeout: 5000 }).catch(() => null) : null,
        ]);
        dirtyCount = st ? st.split(/\r?\n/).filter(Boolean).length : 0;
        unknown = st === null || !/^\d+$/.test(ah?.trim());
        aheadCount = Number(ah?.trim()) || 0;
      }

      let safety = 'main';
      const reasons = [];
      if (!isMain) {
        if (unknown) reasons.push('작업 폴더 상태 확인 실패');
        if (hasActiveTerm) reasons.push('실행 중인 터미널');
        if (wt.locked) reasons.push('잠김');
        if (dirtyCount > 0) reasons.push(`미커밋 ${dirtyCount}건`);
        if (aheadCount > 0) reasons.push(`미병합 커밋 ${aheadCount}개`);
        if (reasons.length > 0) {
          safety = 'protected';
        } else if ((!exists || wt.prunable) && !inProjects) {
          safety = 'safe';
          reasons.push('경로 없음 (정리 가능)');
        } else if (inProjects) {
          safety = 'referenced';
          reasons.push('프로젝트 참조 중');
        } else {
          safety = 'safe';
          reasons.push('병합 완료 · 깨끗함');
        }
      }

      return {
        path: wt.path,
        name: path.basename(wt.path),
        branch: wt.branch || (wt.head ? `detached@${wt.head.slice(0, 7)}` : 'detached'),
        head: wt.head.slice(0, 7),
        isMain,
        exists,
        prunable: wt.prunable,
        locked: wt.locked,
        hasActiveTerm,
        unknown,
        inProjects,
        dirtyCount,
        aheadCount,
        safety,
        reasons,
      };
    };

    const out = [];
    for (let i = 0; i < entries.length; i += 3) {
      out.push(...await Promise.all(entries.slice(i, i + 3).map(inspectOne)));
    }

    const counts = {
      total: out.length,
      safe: out.filter((x) => x.safety === 'safe').length,
      referenced: out.filter((x) => x.safety === 'referenced').length,
      protected: out.filter((x) => x.safety === 'protected').length,
    };
    return { ok: true, root, worktrees: out, counts };
  }

  async function removeWorktree(cwd, targetPath, { force = false, activeCwds = [], referencedNames = [] } = {}) {
    worktreeCache.clear();
    const info = await inspectWorktrees(cwd, { activeCwds, referencedNames });
    const targetLower = path.resolve(String(targetPath || '')).toLowerCase();
    const wt = info.worktrees.find((x) => x.path.toLowerCase() === targetLower);
    if (!wt) throw new Error('해당 워크트리를 찾을 수 없습니다.');
    if (wt.isMain) throw new Error('메인 저장소 워크트리는 삭제할 수 없습니다.');
    if (wt.hasActiveTerm) throw new Error('실행 중인 터미널이 사용 중인 워크트리는 삭제할 수 없습니다.');
    if (wt.unknown || wt.locked) throw new Error(wt.reasons.join(', '));
    if (wt.safety === 'protected' && !force) {
      throw new Error(`보호된 워크트리입니다 (${wt.reasons.join(', ')}). 강제 삭제가 필요합니다.`);
    }

    await gitExec(info.root, ['worktree', 'remove', ...(force ? ['--force'] : []), wt.path], { timeout: 20000 });
    worktreeCache.clear();
    return { ok: true, removed: wt.path, branch: wt.branch };
  }

  async function pruneSafeWorktrees(cwd, { activeCwds = [], referencedNames = [], paths } = {}) {
    worktreeCache.clear();
    const info = await inspectWorktrees(cwd, { activeCwds, referencedNames });
    const allowed = paths === undefined ? null : new Set(Array.isArray(paths) ? paths : []);
    const targets = info.worktrees.filter(x => x.safety === 'safe' && (!allowed || allowed.has(x.path)));
    const removed = [];
    const failed = [];
    for (const wt of targets) {
      try {
        await gitExec(info.root, ['worktree', 'remove', wt.path], { timeout: 20000 });
        removed.push(wt.path);
      } catch (e) {
        failed.push({ path: wt.path, error: e.message });
      }
    }
    worktreeCache.clear();
    return {
      ok: true,
      root: info.root,
      removedCount: removed.length,
      removed,
      failed,
      skippedProtected: info.counts.protected,
      skippedReferenced: info.counts.referenced,
    };
  }

  async function draftCommitMessage(cwd) {
    const root = await resolveRepoRoot(cwd);
    let stat = await gitExec(root, ['diff', '--cached', '--name-status']).catch(() => '');
    let scope = 'staged';
    if (!stat.trim()) {
      stat = await gitExec(root, ['status', '--porcelain=v1']).catch(() => '');
      scope = 'working';
    }
    const lines = stat.split(/\r?\n/).filter(Boolean);
    if (!lines.length) return { ok: true, root, message: '', scope };
    const names = lines.map((l) => {
      const parts = scope === 'staged' ? l.split(/\t+/) : [l.slice(0, 2).trim(), l.slice(3).trim()];
      return path.basename(parts[parts.length - 1] || '');
    }).filter(Boolean);
    const hasFeat = lines.some((l) => /^A|\?\?/.test(l.trim()));
    const prefix = hasFeat ? 'feat' : 'chore';
    const preview = [...new Set(names)].slice(0, 3).join(', ');
    const more = names.length > 3 ? ` 외 ${names.length - 3}개` : '';
    return { ok: true, root, scope, message: `${prefix}: update ${preview}${more}` };
  }

  async function commitChanges(cwd, message, { stageAll = false, expectedStaged } = {}) {
    const root = await resolveRepoRoot(cwd);
    const msg = String(message || '').trim();
    if (!msg) throw new Error('커밋 메시지를 입력하세요.');
    if (expectedStaged !== undefined) {
      const files = (await gitExec(root,['diff','--cached','--name-only','-z'])).split('\0').filter(Boolean);
      const allowed = new Set(Array.isArray(expectedStaged) ? expectedStaged : []);
      if (stageAll || !files.length || files.length!==allowed.size || files.some(file=>!allowed.has(file)))
        throw Error('스테이지 목록이 바뀌었습니다. 전체 변경을 확인하세요.');
    }
    if (stageAll) {
      await gitExec(root, ['add', '-A']);
    }
    const staged = (await gitExec(root, ['diff', '--cached', '--name-only']).catch(() => '')).trim();
    if (!staged) throw new Error('스테이징된 변경 파일이 없습니다. 파일을 스테이지하거나 전체 스테이지 후 커밋하세요.');
    const out = await gitExec(root, ['commit', '-m', msg], { timeout: 20000 });
    const hash = (await gitExec(root, ['rev-parse', '--short', 'HEAD']).catch(() => '')).trim();
    return { ok: true, root, hash, summary: out.trim() };
  }

  async function pushChanges(cwd) {
    const root = await resolveRepoRoot(cwd);
    const branch = (await gitExec(root, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => '')).trim();
    if (!branch || branch === 'HEAD') throw new Error('분리된 HEAD 상태에서는 푸시할 수 없습니다.');
    let hasUpstream = true;
    try { await gitExec(root, ['rev-parse', '--abbrev-ref', '@{u}']); } catch { hasUpstream = false; }
    const args = hasUpstream ? ['push'] : ['push', '-u', 'origin', branch];
    const out = await gitExec(root, args, { timeout: 30000 });
    return { ok: true, root, branch, output: out.trim() || `pushed ${branch}` };
  }

  return {
    resolveRepoRoot,
    compareCheckpoints,
    listCheckpoints,
    createCheckpoint,
    restoreCheckpoint,
    stageFile,
    unstageFile,
    revertFile,
    draftCommitMessage,
    commitChanges,
    pushChanges,
    inspectWorktrees,
    removeWorktree,
    pruneSafeWorktrees,
  };
}

module.exports = { createGitCheckpoints };
