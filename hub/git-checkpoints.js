'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const { addAll, exclude, internal, checkedStaged, stagedNames } = require('./git-internal-paths');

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
  if (full === root) throw Error('저장소 전체를 파일로 선택할 수 없습니다.');
  return { clean:path.relative(root,full).split(path.sep).join('/'), full };
}

function createStore(dataDir) {
  const storePath = path.join(dataDir || path.join(__dirname, 'data'), 'git-checkpoints.json');
  function load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      if (!parsed?.repos || typeof parsed.repos!=='object' || Array.isArray(parsed.repos) ||
          !Object.values(parsed.repos).every(Array.isArray)) throw new SyntaxError();
      return parsed;
    } catch (err) {
      if (err.code==='ENOENT') return {repos:{}};
      if (err instanceof SyntaxError) throw new Error('체크포인트 목록을 읽지 못했습니다.');
      throw err;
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
        await gitExec(root, addAll, { env });
        const treeSha = (await gitExec(root, ['write-tree'], { env })).trim();

        const statusRaw = await gitExec(root, ['status', '--porcelain=v1', '--', '.', exclude]).catch(() => '');
        const dirtyCount = statusRaw ? statusRaw.split(/\r?\n/).filter(Boolean).length : 0;

        // Deduplicate against latest checkpoint with identical treeSha + headSha when auto-capturing
        const latest = store.load().repos[key]?.[0];
        if (dedupe && latest?.treeSha === treeSha && latest.headSha === headSha) {
          lastAutoAtByRepo.set(key, Date.now());
          return { ok: true, skipped: true, reason: 'unchanged', checkpoint: latest };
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

        // Other repositories share this file and may have finished during the Git commands.
        const data = store.load();
        const next = [record, ...(data.repos[key] || [])];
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

    checkedStaged(await gitExec(root, stagedNames));
    const backup = await createCheckpoint(root, { label: `복원 전 자동 백업 (${target.label})`, source: 'backup', distinct:true });
    await require('./git-restore-guard')(root, gitExec, backup.checkpoint.treeSha, target.treeSha);
    const removed = (await gitExec(root, ['diff','--name-only','--no-renames','--diff-filter=D','-z',
      backup.checkpoint.treeSha, target.treeSha, '--', '.', exclude])).split('\0').filter(Boolean);

    // Limit removal to files captured in the backup. Never reset the user's index.
    const index = path.join(os.tmpdir(), 'ach-restore-' + crypto.randomUUID());
    const env = { GIT_INDEX_FILE:index };
    try {
      await gitExec(root, ['read-tree', backup.checkpoint.treeSha], { env });
      if (backup.checkpoint.treeSha !== target.treeSha)
        await gitExec(root, ['restore', '--worktree', '--source=' + target.treeSha, '--', '.', exclude], { env });
    } finally {
      await fs.promises.unlink(index).catch(()=>{});
    }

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
      await gitExec(root, addAll);
      return { ok: true, root, all: true };
    }
    const { clean } = assertSafeRelPath(root, relPath);
    if (internal(clean)) throw Error('Hub 내부 작업 폴더는 스테이지할 수 없습니다.');
    await gitExec(root, ['add', '--', ':(literal)' + clean, exclude]);
    return { ok: true, root, file: clean };
  }

  async function unstageFile(cwd, relPath) {
    const root = await resolveRepoRoot(cwd);
    const { clean } = assertSafeRelPath(root, relPath);
    const spec = ':(literal)' + clean;
    await gitExec(root, ['restore', '--staged', '--', spec]).catch(() => gitExec(root, ['reset', 'HEAD', '--', spec]));
    return { ok: true, root, file: clean };
  }

  async function revertFile(cwd, relPath, { untracked = false } = {}) {
    const root = await resolveRepoRoot(cwd);
    const { clean, full } = assertSafeRelPath(root, relPath);
    if (internal(clean)) throw Error('Hub 내부 작업 폴더는 되돌릴 수 없습니다.');
    const spec = ':(literal)' + clean;
    const stat = await fs.promises.lstat(full).catch(err=>{ if (err.code !== 'ENOENT') throw err; });
    if (stat && !stat.isFile()) throw Error('일반 파일 하나만 선택하세요.');
    if (untracked) {
      const others = await gitExec(root, ['ls-files','-z','--others','--exclude-standard','--',spec]);
      if (others !== clean+'\0') throw Error('추적하지 않는 파일인지 다시 확인하세요.');
    } else if ((await gitExec(root, ['ls-tree','-z','--name-only','HEAD','--',spec])) !== clean+'\0'
        || (await gitExec(root, ['cat-file','-t','HEAD:'+clean])).trim() !== 'blob') {
      throw Error('현재 커밋에 있는 파일 하나만 선택하세요.');
    }
    const backup = await createCheckpoint(root, { label: `파일 되돌리기 전 백업 (${path.basename(clean)})`, source: 'backup', distinct:true });
    if (untracked) {
      const oid = await gitExec(root, ['rev-parse','--verify',backup.checkpoint.treeSha+':'+clean]);
      if (oid !== await gitExec(root, ['hash-object','--',clean])) throw Error('백업 후 파일이 변경되었습니다.');
      await fs.promises.unlink(full);
    } else {
      const state = await gitExec(root, ['status','--porcelain=v1','-z','--no-renames','--',spec]);
      if (state && state[0] !== ' ' && state[1] !== ' ')
        throw Error('스테이지와 작업 파일이 서로 다릅니다. 두 변경을 확인한 뒤 다시 시도하세요.');
      await gitExec(root, ['checkout', 'HEAD', '--', spec]);
    }
    return { ok:true, root, file:clean, untracked, backup:backup.checkpoint };
  }

  // Each call spawns ~2 git processes per worktree, and on Windows spawn blocks the Hub's event loop.
  // Share in-flight calls and cache briefly so repeated panel refreshes don't flood the server.
  const worktreeCache = new Map();
  const WORKTREE_CACHE_MS = 20_000;
  function inspectWorktrees(cwd, opts = {}) {
    const key = `${path.resolve(cwd || '').toLowerCase()}|${(opts.activeCwds || []).join(';').toLowerCase()}|${(opts.referencedNames || []).join(';').toLowerCase()}`;
    const hit = worktreeCache.get(key);
    if (hit && (hit.promise || Date.now() - hit.at < WORKTREE_CACHE_MS)) return hit.promise || Promise.resolve(hit.value);
    if (!require('node:worker_threads').isMainThread) return inspectWorktreesUncached(cwd,opts);
    const promise = require('./session-isolation').inspect(cwd,opts).then(
      (value) => {
        if (worktreeCache.get(key)?.promise === promise) worktreeCache.set(key, { at: Date.now(), value });
        return value;
      },
      (err) => { if (worktreeCache.get(key)?.promise === promise) worktreeCache.delete(key); throw err; },
    );
    if (worktreeCache.size >= 32) worktreeCache.delete(worktreeCache.keys().next().value);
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
    const mainHead = entries[0]?.head;
    const aheadByHead = new Map();
    function ahead(head) {
      if (!head || !mainHead) return null;
      if (head === mainHead) return '0';
      if (!aheadByHead.has(head)) aheadByHead.set(head,
        gitExec(root, ['rev-list', '--count', mainHead+'..'+head], {timeout:5000}).catch(()=>null));
      return aheadByHead.get(head);
    }
    const inspectOne = async (wt) => {
      const wtLower = wt.path.toLowerCase();
      const isMain = wtLower === mainRootLower;
      const exists = fs.existsSync(wt.path);
      const contains = value => value === wtLower || value.startsWith(wtLower + path.sep);
      const hasActiveTerm = [...activeSet].some(contains);
      const current = wtLower === root.toLowerCase();
      const baseName = path.basename(wt.path).toLowerCase();
      const inProjects = refSet.has(baseName) || [...refSet].some(contains);

      let unknown = false;
      let dirtyCount = 0;
      let ignored = false;
      let aheadCount = 0;
      if (!isMain && exists && !wt.prunable) {
        const [st, ah] = await Promise.all([
          gitExec(wt.path, ['status', '--porcelain=v1', '--untracked-files=normal', '--ignored=matching', '--ignore-submodules=none'], { timeout: 5000 }).catch(() => null),
          ahead(wt.head),
        ]);
        ignored = /^!! /m.test(st || '');
        dirtyCount = st ? st.split(/\r?\n/).filter(line=>line && !line.startsWith('!! ')).length : 0;
        unknown = st === null || !/^\d+$/.test(ah?.trim());
        aheadCount = Number(ah?.trim()) || 0;
      }

      let safety = 'main';
      const reasons = [];
      if (!isMain) {
        if (current) reasons.push('현재 Git 작업 폴더');
        if (ignored) reasons.push('Git 무시 파일 포함');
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
    if (wt.unknown || wt.locked || !path.relative(wt.path,info.root)) throw new Error(wt.reasons.join(', '));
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
    const stat = await gitExec(root, ['status', '--porcelain=v1', '-z', '--no-renames', '--', '.', exclude]);
    const all = stat.split('\0').filter(Boolean);
    const staged = all.filter(line => ![' ', '?', '!'].includes(line[0]));
    const scope = staged.length ? 'staged' : 'working';
    const lines = staged.length ? staged : all;
    if (!lines.length) return { ok: true, root, message: '', scope };
    const names = lines.map(line => path.basename(line.slice(3)));
    const hasFeat = lines.some(line => line[0] === 'A' || line.startsWith('??'));
    const prefix = hasFeat ? 'feat' : 'chore';
    const preview = [...new Set(names)].slice(0, 3).join(', ');
    const more = names.length > 3 ? ` 외 ${names.length - 3}개` : '';
    return { ok: true, root, scope, message: `${prefix}: update ${preview}${more}` };
  }

  async function commitChanges(cwd, message, { stageAll = false, expectedStaged, review } = {}) {
    const root = await resolveRepoRoot(cwd);
    const msg = String(message || '').trim();
    if (!msg) throw new Error('커밋 메시지를 입력하세요.');
    checkedStaged(await gitExec(root, stagedNames));
    if (expectedStaged !== undefined) {
      const allowed = new Set(Array.isArray(expectedStaged) ? expectedStaged : []);
      const files = checkedStaged(await gitExec(root, ['diff','--cached','--name-only','-z']));
      if (stageAll || !files.length || files.length!==allowed.size || files.some(file=>!allowed.has(file)))
        throw Error('스테이지 목록이 바뀌었습니다. 전체 변경을 확인하세요.');
    }
    const stamp = review === undefined ? await require('./git-review-stamp')(root,gitExec,stageAll) : review;
    const out = await require('./git-reviewed-commit')(root,gitExec,stamp,stageAll,msg);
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
    reviewStamp:root=>require('./git-review-stamp')(root,gitExec),
    commitChanges,
    pushChanges,
    inspectWorktrees,
    removeWorktree,
    pruneSafeWorktrees,
  };
}

module.exports = { createGitCheckpoints };
