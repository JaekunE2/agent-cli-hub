'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const POLICIES = ['ask', 'auto', 'off'];
const CHECK_INTERVAL_MS = 6 * 3600e3;
const FIRST_CHECK_MS = 45e3;

function parseSemver(raw) {
  const s = String(raw || '').trim().replace(/^v/i, '');
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(s);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: m[4] ? m[4].split('.') : [],
  };
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  const base = pa.major - pb.major || pa.minor - pb.minor || pa.patch - pb.patch;
  if (base !== 0) return base;
  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1;
  if (pb.pre.length === 0) return -1;
  const len = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < len; i++) {
    if (i >= pa.pre.length) return -1;
    if (i >= pb.pre.length) return 1;
    const x = pa.pre[i];
    const y = pb.pre[i];
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) {
      const diff = Number(x) - Number(y);
      if (diff !== 0) return diff;
    } else if (nx !== ny) {
      return nx ? -1 : 1;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

function parseGithubRepo(remoteUrl) {
  const raw = String(remoteUrl || '').trim();
  if (!raw) return null;
  const m = /(?:github\.com[:/])([a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}?)(?:\.git)?\/?$/i.exec(raw);
  return m ? m[1] : null;
}

function safeJsonRead(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

function createHubUpdater(deps = {}) {
  const baseDir = deps.baseDir || __dirname;
  const repoRoot = deps.repoRoot || path.resolve(baseDir, '..');
  const stateFile = deps.stateFile || path.join(baseDir, 'data', 'hub-update.json');
  const fetchFn = deps.fetchFn || globalThis.fetch;
  const gitExec = deps.gitExec || ((args, opts = {}) =>
    execFileAsync('git', args, { cwd: repoRoot, timeout: 30000, windowsHide: true, ...opts })
      .then((r) => String(r.stdout || '').trim()));
  const runCmd = deps.runCmd || ((cmd, args, opts = {}) => {
    const winBatch = process.platform === 'win32' && /\.(?:cmd|bat)$/i.test(String(cmd || ''));
    return execFileAsync(cmd, args, { cwd: repoRoot, timeout: 120000, windowsHide: true, ...(winBatch ? { shell: true } : {}), ...opts });
  });
  const restartServer = deps.restartServer || (() => {
    spawn(process.execPath, [path.join(baseDir, 'ccd.js'), 'restart'], {
      cwd: baseDir,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
  });
  const getTerms = deps.getTerms || (() => new Map());
  const getGpuQ = deps.getGpuQ || (() => ({ snapshot: () => ({ active: [] }) }));
  const getPtyHostPid = deps.getPtyHostPid || (() => 0);
  const procTable = deps.procTable || (async () => null);

  let etag = '';
  let checkingPromise = null;
  let runningPromise = null;
  let progress = { active: false, phase: 'idle', percent: 0, message: '', error: null, startedAt: null };

  function loadState() {
    const raw = safeJsonRead(stateFile, {});
    return {
      policy: POLICIES.includes(raw.policy) ? raw.policy : 'ask',
      skip: typeof raw.skip === 'string' ? raw.skip : null,
      checkedAt: typeof raw.checkedAt === 'string' ? raw.checkedAt : null,
      error: typeof raw.error === 'string' ? raw.error : null,
      available: raw.available && typeof raw.available === 'object' ? raw.available : null,
      rollback: raw.rollback && typeof raw.rollback === 'object' ? raw.rollback : null,
      postUpdateNote: raw.postUpdateNote && typeof raw.postUpdateNote === 'object' ? raw.postUpdateNote : null,
    };
  }

  function saveState(st) {
    writeJsonAtomic(stateFile, st);
  }

  function setProgress(phase, percent, message, error = null) {
    progress = {
      active: phase !== 'idle' && phase !== 'done' && phase !== 'error',
      phase,
      percent,
      message,
      error,
      startedAt: progress.startedAt || (phase !== 'idle' ? new Date().toISOString() : null),
    };
  }

  async function getLocalInfo() {
    const rootVersionFile = path.join(repoRoot, 'VERSION');
    const rootVersion = fs.existsSync(rootVersionFile) ? fs.readFileSync(rootVersionFile, 'utf8').trim().replace(/^v/i, '') : '';
    const pkg = safeJsonRead(path.join(baseDir, 'package.json'), {});
    const tauri = safeJsonRead(path.join(repoRoot, 'desktop', 'tauri.conf.json'), {});
    const pkgVersion = parseSemver(rootVersion) ? rootVersion : (typeof pkg.version === 'string' ? pkg.version : '0.0.0');
    const tauriVersion = typeof tauri.version === 'string' ? tauri.version : '';
    const isGitRepo = fs.existsSync(path.join(repoRoot, '.git'));

    let commit = '';
    let fullCommit = '';
    let branch = '';
    let tag = '';
    let remoteUrl = '';
    let repo = typeof deps.repo === 'string' ? deps.repo : '';

    if (isGitRepo) {
      commit = await gitExec(['rev-parse', '--short', 'HEAD']).catch(() => '');
      fullCommit = await gitExec(['rev-parse', 'HEAD']).catch(() => '');
      branch = await gitExec(['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => '');
      tag = await gitExec(['describe', '--tags', '--exact-match']).catch(() => '');
      remoteUrl = await gitExec(['remote', 'get-url', 'origin']).catch(() => '');
      if (!repo) repo = parseGithubRepo(remoteUrl) || '';
    }

    const version = parseSemver(tag) ? tag.replace(/^v/i, '') : pkgVersion;
    const isDetachedHead = isGitRepo && branch === 'HEAD';
    const versionMismatch = (tauriVersion && parseSemver(tauriVersion) && parseSemver(version) && compareSemver(version, tauriVersion) !== 0)
      ? { hub: version, desktop: tauriVersion }
      : null;
    return {
      version,
      displayVersion: tag || `v${version}`,
      pkgVersion,
      tauriVersion,
      versionMismatch,
      tag,
      commit,
      fullCommit,
      branch,
      isDetachedHead,
      repo,
      isGitRepo,
    };
  }

  async function fetchLatestFromGitHub(repo, force) {
    if (!fetchFn) throw new Error('fetch를 사용할 수 없습니다.');
    const headers = {
      'User-Agent': 'Agent-CLI-Hub',
      Accept: 'application/vnd.github+json',
    };
    if (!force && etag) headers['If-None-Match'] = etag;

    const relRes = await fetchFn(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers,
      signal: AbortSignal.timeout(10000),
    });

    if (relRes.status === 304) return { notModified: true };
    if (relRes.ok) {
      const nextEtag = relRes.headers?.get?.('etag');
      if (nextEtag) etag = nextEtag;
      const rel = await relRes.json();
      const tag = String(rel.tag_name || '').trim();
      if (!parseSemver(tag)) throw new Error(`유효하지 않은 릴리즈 태그 형식입니다: ${tag || '(없음)'}`);
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const desktopRaw = assets.find((a) => /\.(?:exe|msi|zip)$/i.test(String(a.name || '')) && a.state === 'uploaded')
        || assets.find((a) => /\.(?:exe|msi|zip)$/i.test(String(a.name || '')));
      const desktopAsset = desktopRaw ? {
        name: String(desktopRaw.name || ''),
        url: String(desktopRaw.browser_download_url || ''),
        size: Number(desktopRaw.size || 0),
      } : null;
      return {
        source: 'release',
        tag,
        version: tag.replace(/^v/i, ''),
        name: String(rel.name || tag).trim(),
        notes: String(rel.body || '').trim(),
        url: String(rel.html_url || ''),
        publishedAt: String(rel.published_at || ''),
        desktopAsset,
      };
    }

    if (relRes.status === 404) return { none: true };
    throw new Error(`GitHub 릴리즈 확인 실패 (HTTP ${relRes.status})`);
  }

  async function preflight() {
    const local = await getLocalInfo();
    const termsMap = getTerms();
    const runningTerms = [...termsMap.values()].filter((t) => t.exited === null);
    const ptySurvives = Boolean(getPtyHostPid());
    const activeGpu = getGpuQ()?.snapshot?.()?.active || [];

    let atRisk = [];
    if (!ptySurvives && runningTerms.length > 0 && activeGpu.length > 0) {
      const table = await procTable().catch(() => null);
      const termPids = new Set(runningTerms.map((t) => t.pid).filter(Boolean));
      for (const job of activeGpu) {
        if (job.detachedJob || job.survived) continue;
        const roots = [job.holderPid, job.childPid, ...(job.holderPids || [])].filter(Boolean);
        const inTerm = roots.some((pid) => {
          for (let cur = pid, i = 0; cur && i < 30; i++) {
            if (termPids.has(cur)) return true;
            cur = table?.get(cur)?.ppid;
          }
          return false;
        });
        if (inTerm) atRisk.push({ id: job.id, label: job.label, by: job.requester?.title || null });
      }
    }

    let dirtyFiles = [];
    if (local.isGitRepo) {
      const status = await gitExec(['status', '--porcelain']).catch(() => '');
      dirtyFiles = status ? status.split(/\r?\n/).filter(Boolean).slice(0, 50) : [];
    }

    let branchWarning = '';
    if (local.isDetachedHead) {
      branchWarning = '현재 detached HEAD 상태입니다. 필요 시 업데이트 후 브랜치를 확인하세요.';
    } else if (local.branch && !['main', 'master'].includes(local.branch)) {
      branchWarning = `현재 '${local.branch}' 브랜치에서 실행 중입니다.`;
    }

    return {
      isGitRepo: local.isGitRepo,
      branch: local.branch,
      isDetachedHead: local.isDetachedHead,
      branchWarning,
      versionMismatch: local.versionMismatch,
      runningTerms: runningTerms.length,
      ptySurvives,
      activeGpuCount: activeGpu.length,
      atRisk,
      dirtyFiles,
    };
  }

  async function checkLatest({ force = false } = {}) {
    if (checkingPromise) return checkingPromise;
    checkingPromise = (async () => {
      const local = await getLocalInfo();
      const st = loadState();
      if (!local.repo) {
        st.error = 'GitHub 원격 저장소(origin)를 찾을 수 없습니다.';
        st.checkedAt = new Date().toISOString();
        saveState(st);
        return getState();
      }
      try {
        const latest = await fetchLatestFromGitHub(local.repo, force);
        st.checkedAt = new Date().toISOString();
        st.error = null;
        if (latest.notModified) {
          if (st.available && compareSemver(st.available.version, local.version) <= 0) {
            st.available = null;
          }
        } else if (latest.none) {
          st.available = null;
        } else if (compareSemver(latest.version, local.version) > 0) {
          st.available = {
            ...latest,
            from: local.displayVersion,
            foundAt: st.available?.version === latest.version ? st.available.foundAt : new Date().toISOString(),
          };
        } else {
          st.available = null;
        }
        saveState(st);

        if (st.policy === 'auto' && st.available && st.skip !== st.available.version && !runningPromise) {
          const pf = await preflight();
          if (pf.isGitRepo && pf.dirtyFiles.length === 0 && pf.atRisk.length === 0 && (pf.ptySurvives || pf.runningTerms === 0)) {
            void applyUpdate({ stash: false, force: false }).catch(() => {});
          }
        }
      } catch (e) {
        st.checkedAt = new Date().toISOString();
        st.error = e.message;
        saveState(st);
      }
      return getState();
    })().finally(() => {
      checkingPromise = null;
    });
    return checkingPromise;
  }

  async function applyUpdate({ stash = false, force = false } = {}) {
    if (runningPromise) throw Object.assign(new Error('업데이트가 이미 진행 중입니다.'), { code: 409 });

    const st = loadState();
    const target = st.available;
    if (!target?.tag) throw Object.assign(new Error('설치할 새 릴리즈가 없습니다.'), { code: 400 });

    const local = await getLocalInfo();
    if (!local.isGitRepo) throw Object.assign(new Error('Git 저장소가 아니어서 자동 설치를 지원하지 않습니다.'), { code: 400 });

    const pf = await preflight();
    if (pf.dirtyFiles.length > 0 && !stash) {
      throw Object.assign(new Error('로컬에 수정된 파일이 있습니다. 변경사항 임시 보관(stash)을 선택하거나 정리 후 다시 시도하세요.'), {
        code: 409,
        dirtyFiles: pf.dirtyFiles,
      });
    }
    if (pf.atRisk.length > 0 && !force) {
      throw Object.assign(new Error('실행 중인 GPU 작업이 있어 재시작 시 중단될 수 있습니다.'), {
        code: 409,
        atRisk: pf.atRisk,
      });
    }

    progress.startedAt = new Date().toISOString();
    setProgress('preflight', 10, '업데이트 사전 점검 중…');

    let checkedOut = false;
    let usedFastForward = false;
    let stashed = false;
    const prevCommit = local.fullCommit;
    const prevBranch = local.branch;
    const prevTag = local.tag;
    const prevDisplay = local.displayVersion;

    runningPromise = (async () => {
      try {
        if (pf.dirtyFiles.length > 0 && stash) {
          setProgress('stash', 22, '로컬 수정사항 임시 보관(git stash) 중…');
          await gitExec(['stash', 'push', '-u', '-m', `hub-update-${Date.now()}`]);
          stashed = true;
        }

        setProgress('fetch', 40, `원격 릴리즈 태그(${target.tag}) 커밋 가져오는 중…`);
        await gitExec(['fetch', '--tags', '--force', 'origin']);
        await gitExec(['fetch', '--force', 'origin', `refs/tags/${target.tag}:refs/tags/${target.tag}`]).catch(() => {});

        setProgress('checkout', 60, `${target.tag} 버전 적용 중…`);
        const onBranch = Boolean(prevBranch && prevBranch !== 'HEAD');
        let canFastForward = false;
        if (onBranch && prevCommit) {
          canFastForward = await gitExec(['merge-base', '--is-ancestor', 'HEAD', target.tag]).then(() => true, () => false);
        }
        if (canFastForward) {
          await gitExec(['merge', '--ff-only', target.tag]);
          usedFastForward = true;
        } else {
          await gitExec(['checkout', target.tag]);
        }
        checkedOut = true;

        const diffFiles = prevCommit
          ? await gitExec(['diff', '--name-only', prevCommit, 'HEAD', '--', 'hub/package.json', 'hub/package-lock.json']).catch(() => '')
          : '';
        if (diffFiles) {
          setProgress('deps', 75, '패키지 의존성(npm install) 업데이트 중…');
          const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
          await runCmd(npmCmd, ['install', '--omit=dev', '--no-audit', '--no-fund'], { cwd: baseDir });
        }

        const setupPs1 = path.join(repoRoot, 'setup.ps1');
        if (process.platform === 'win32' && fs.existsSync(setupPs1)) {
          setProgress('setup', 88, '스킬 및 에이전트 설정(setup.ps1) 반영 중…');
          await runCmd('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', setupPs1], { cwd: repoRoot });
        }

        setProgress('save', 94, '업데이트 로그 저장 중…');
        const afterLocal = await getLocalInfo();
        const next = loadState();
        next.rollback = prevCommit ? {
          commit: prevCommit,
          branch: prevBranch && prevBranch !== 'HEAD' ? prevBranch : '',
          tag: prevTag,
          version: prevDisplay,
          savedAt: new Date().toISOString(),
        } : null;
        next.postUpdateNote = {
          version: target.tag,
          previousVersion: prevDisplay,
          name: target.name || target.tag,
          notes: target.notes || '',
          url: target.url || '',
          desktopAsset: target.desktopAsset || null,
          versionMismatch: afterLocal.versionMismatch,
          detachedHead: afterLocal.isDetachedHead,
          stashed,
          updatedAt: new Date().toISOString(),
        };
        next.available = null;
        next.skip = null;
        next.error = null;
        saveState(next);

        setProgress('restarting', 98, '허브 서버를 재시작하는 중… (실행 중인 터미널은 유지됩니다)');
        restartServer();
        setProgress('done', 100, `${target.tag} 업데이트 완료. 서버 재연결 대기 중…`);
        return { ok: true, version: target.tag };
      } catch (e) {
        if (checkedOut && prevCommit) {
          if (usedFastForward) {
            await gitExec(['reset', '--hard', prevCommit]).catch(() => {});
          } else if (prevBranch && prevBranch !== 'HEAD') {
            await gitExec(['checkout', prevBranch]).catch(() => {});
          } else {
            await gitExec(['checkout', prevTag || prevCommit]).catch(() => {});
          }
        }
        if (stashed) {
          await gitExec(['stash', 'pop']).catch(() => {});
        }
        setProgress('error', 0, '업데이트 실패', e.message);
        throw e;
      } finally {
        runningPromise = null;
      }
    })();

    return { ok: true, started: true, done: runningPromise };
  }

  async function rollbackUpdate() {
    if (runningPromise) throw Object.assign(new Error('다른 업데이트 작업이 진행 중입니다.'), { code: 409 });
    const st = loadState();
    const rb = st.rollback;
    if (!rb?.commit) throw Object.assign(new Error('되돌릴 이전 버전 정보가 없습니다.'), { code: 400 });

    const local = await getLocalInfo();
    if (!local.isGitRepo) throw Object.assign(new Error('Git 저장소가 아닙니다.'), { code: 400 });

    const pf = await preflight();
    if (pf.dirtyFiles.length > 0) {
      throw Object.assign(new Error('로컬에 수정된 파일이 있어 롤백할 수 없습니다. 변경사항을 정리 후 시도하세요.'), {
        code: 409,
        dirtyFiles: pf.dirtyFiles,
      });
    }

    progress.startedAt = new Date().toISOString();
    setProgress('rollback', 35, `이전 버전(${rb.version || rb.commit.slice(0, 7)})으로 되돌리는 중…`);

    runningPromise = (async () => {
      try {
        const curCommit = local.fullCommit;
        if (rb.branch && rb.branch !== 'HEAD') {
          await gitExec(['checkout', rb.branch]);
          await gitExec(['reset', '--hard', rb.commit]);
        } else {
          await gitExec(['checkout', rb.tag || rb.commit]);
        }
        const diffFiles = curCommit
          ? await gitExec(['diff', '--name-only', curCommit, 'HEAD', '--', 'hub/package.json', 'hub/package-lock.json']).catch(() => '')
          : '';
        if (diffFiles) {
          setProgress('deps', 70, '이전 버전 패키지 의존성 복원 중…');
          const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
          await runCmd(npmCmd, ['install', '--omit=dev', '--no-audit', '--no-fund'], { cwd: baseDir });
        }
        const next = loadState();
        next.rollback = null;
        next.postUpdateNote = {
          version: rb.version || rb.commit.slice(0, 7),
          previousVersion: local.displayVersion,
          name: `${rb.version || rb.commit.slice(0, 7)} (롤백 완료)`,
          notes: '이전 버전으로 복구되었습니다.',
          updatedAt: new Date().toISOString(),
        };
        saveState(next);

        setProgress('restarting', 96, '허브 서버를 재시작하는 중…');
        restartServer();
        setProgress('done', 100, '이전 버전으로 복구되었습니다.');
        return { ok: true };
      } catch (e) {
        setProgress('error', 0, '롤백 실패', e.message);
        throw e;
      } finally {
        runningPromise = null;
      }
    })();

    return { ok: true, started: true, done: runningPromise };
  }

  function setPolicy({ policy, skip } = {}) {
    const st = loadState();
    if (policy !== undefined) {
      if (!POLICIES.includes(policy)) {
        throw Object.assign(new Error(`지원하지 않는 정책입니다: ${POLICIES.join(', ')}`), { code: 400 });
      }
      st.policy = policy;
    }
    if (skip !== undefined) {
      st.skip = skip ? (st.available?.version || String(skip)) : null;
    }
    saveState(st);
    return getState();
  }

  function dismissNote() {
    const st = loadState();
    st.postUpdateNote = null;
    saveState(st);
    return { ok: true };
  }

  async function getState() {
    const local = await getLocalInfo();
    const st = loadState();
    const available = st.available && compareSemver(st.available.version, local.version) > 0 ? st.available : null;
    const pending = Boolean(available) && st.policy !== 'off' && st.skip !== available.version;
    return {
      local,
      available,
      policy: st.policy,
      skip: st.skip,
      pending,
      checkedAt: st.checkedAt,
      error: st.error,
      progress,
      rollback: st.rollback,
      postUpdateNote: st.postUpdateNote,
    };
  }

  let firstTimer = null;
  let intervalTimer = null;
  if (deps.updateChecks) {
    firstTimer = setTimeout(() => { void checkLatest().catch(() => {}); }, FIRST_CHECK_MS);
    firstTimer.unref?.();
    intervalTimer = setInterval(() => { void checkLatest().catch(() => {}); }, CHECK_INTERVAL_MS);
    intervalTimer.unref?.();
  }

  function stop() {
    clearTimeout(firstTimer);
    clearInterval(intervalTimer);
  }

  return {
    getLocalInfo,
    checkLatest,
    preflight,
    applyUpdate,
    rollbackUpdate,
    setPolicy,
    dismissNote,
    getState,
    stop,
  };
}

module.exports = {
  createHubUpdater,
  parseSemver,
  compareSemver,
  parseGithubRepo,
};
