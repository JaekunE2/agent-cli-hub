'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const gitVersion = require('util').promisify(execFile);
const { versionDirty } = require('./project-version-status');

const { resolveTaskConfig, computeHarnessStats } = require('./project-harness');
const { runProjectAutopilot, completeAutopilotTask, cleanupCompletedProjectTerminals } = require('./project-autopilot');
const { versionFolder, copyVersion, versionWorkspace, withGitVersionWorkspace, scanVersion } = require('./version-files');
const { createFileRuns, fileRunPath } = require('./project-file-runs');
const { compareProjectSnapshots } = require('./project-result-files');
const { projectDeliveryResult } = require('./project-history');
const { releaseFile, deployment, behaviorStatus, releaseSummary, verificationScope, earlierVerification } = require('./project-release');
const projectSessionRuns = require('./project-session-runs');
const { createSubChatWorkspace, applySubChatWorkspace, closeSubChatWorkspace } = require('./project-subchat-workspace');
const { VERSION_RE } = require('./project-validation');
const { requiredMcpMessage } = require('./vault-cli-ops');
const { inspectGit } = require('./git-inspector');
const { createGitCheckpoints } = require('./git-checkpoints');
const codeWorkspace = require('./code-workspace');
const { diagramFile, saveDiagram, diagramSource } = require('./floorplan-diagram-store');
const { serve: serveArtifact, kindOf: artifactKind } = require('./artifacts');
const { local } = require('./routes-workspace-folders');
const { discoverEverything, detectEverything } = require('./everything-discovery');
const { everythingDownload } = require('./everything-download');
const projectLeader = require('./project-leader');
const { projectLeaderActivity } = require('./project-leader-activity');
const { isProjectApi, cleanProjectApi, projectApiTarget, projectProviderSummary, runProjectApiPlan } = require('./project-providers');

const projectAgents = ['codex', 'claude', 'agy', 'cursor'];

/** Create project CRUD, workspace filesystem, planning, sub-chat, and floorplan routes. */
function createProjectRoutes(hub) {
  const remoteRows = require('./remote-rows')();
  const {
    baseDir, config, projects, index, accountPrefs, unifiedVault,
    deleteCliRecord, recordUuid, cleanModelEffort,
    generatePlan, generateSubtasks, inspectWorkspace, scanFloorplan, runTaskSubChatTurn,
    ownedRoots, verifiedRoot, probeRoot, stopTerminal, pickDirectory,
  } = hub;

  const cursorExe=config.cursorAgent || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(),'AppData','Local'),'cursor-agent','cursor-agent.cmd');
  const cursorPlan=path.isAbsolute(cursorExe) && fs.existsSync(cursorExe);
  const planExecutable=agent=>{
    if(agent==='cursor'){
      if(!cursorPlan)throw Error('Cursor Agent를 확인하거나 다른 설계 실행기를 지정하세요.');
      return cursorExe;
    }
    return agent==='agy'?hub.agyExe():agent==='claude'?'claude.exe':hub.codexExe();
  };
  const PROJECTS_DIR = path.resolve(config.projectsDir || path.join(baseDir, '..', 'projects'));
  const VERSION_DIR = path.resolve(config.versionStorageDir || path.join(baseDir, '..', '..', 'agent-cli-hub-versions'));
  hub.fileRuns = createFileRuns(hub, VERSION_DIR);
  const gitCheckpoints = createGitCheckpoints({ dataDir: path.join(baseDir, 'data') });
  const codeOperations = require('./code-workspace-operations').createCodeOperations(path.join(baseDir, 'data'));
  const everything = require('./workspace-everything').workspaceEverything(path.join(baseDir, 'data', 'workspace-search.json'));
  const esDownload = everythingDownload(path.join(baseDir, 'data'));
  const findEs = () => {
    const saved = everything.settings().executable;
    if (typeof saved === 'string' && path.isAbsolute(saved) && !/^[/\\]{2}/.test(saved) && path.basename(saved).toLowerCase() === 'es.exe') {
      try { if (fs.statSync(saved).isFile()) return saved; } catch {}
    }
    return discoverEverything(undefined, undefined, 'es.exe', esDownload.dir);
  };
  hub.gitCheckpoints = gitCheckpoints;
  hub.snapshotCodeTurn = (cwd) => require('./non-git-turn-snapshot').snapshotTurn(cwd, codeOperations.backup);
  const copyingVersions = new Set();
  const planningLocks = new Map(); // lockKey -> startedAt
  const activePlanRuns = new Map(); // lockKey -> { sig, promise, controller }
  hub.projectPlanCount = () => Math.max(planningLocks.size,activePlanRuns.size) + copyingVersions.size + deletingProjects.size;
  const isPlanningLocked = (key) => {
    const at = planningLocks.get(key);
    if (!at) return false;
    if (Date.now() - at > 150_000) { planningLocks.delete(key); return false; }
    return true;
  };
  let projectPlanState = { active: false, agent: '', name: '', startedAt: 0, stage: '', pct: 0, logs: [] };
  const taskChatActive = new Map();
  const subChatWorkspaceLocks = new Set();
  const unresolvedSubChatTurn = message => ['accepted', 'running'].includes(message?.turn?.state);
  const pendingPlanRecords = new Map();
  const deletingProjects = new Set();

  function savedFileRunPath(project, id, phase) {
    const run = project?.fileRuns?.find((item) => item.id === id);
    if (!run?.startedAt || !(phase === 'start' || (phase === 'finish' && run.finishedAt))) {
      throw new Error('저장된 작업 스냅샷을 찾을 수 없습니다.');
    }
    return fileRunPath(VERSION_DIR, project.id, run.id, phase);
  }

  async function captureVersionResults(project, number, tasks, sourceRunId = '', sourcePhase = '') {
    const results = [];
    for (const task of tasks) {
      const run = project.fileRuns?.find(item => item.id === (sourceRunId || task.lastRun?.fileRunId));
      if (sourcePhase === 'start') {
        results.push({ id: task.id, title: run?.title || task.title, stage: 'doing', runId: run?.id || '',
          output: '', verification: null, files: [], total: 0, source: 'start' });
        continue;
      }
      const term = hub.terms?.get(task.lastRun?.termId);
      const output = (sourceRunId && sourceRunId !== task.lastRun?.fileRunId ? '' :
        (term && projectDeliveryResult(hub, term, { includeReply: true })?.text) || task.lastOutput || '').slice(0, 6000);
      const check = hub.verificationRuns?.forTask(project.id, task.id)?.[0];
      let files = [];
      let fileError;
      if (run?.finishedAt) {
        try { files = await compareProjectSnapshots(savedFileRunPath(project, run.id, 'start'), savedFileRunPath(project, run.id, 'finish')); }
        catch { fileError = '실행 스냅샷의 변경 파일을 확인할 수 없습니다.'; }
      }
      results.push({ id: task.id, title: run?.title || task.title, stage: task.stage, runId: run?.id || '', output,
        verification: !sourceRunId || sourceRunId === task.lastRun?.fileRunId ? (check ? {
          status: check.status, older: earlierVerification(check,verificationScope(project,task)),
        } : null) : null, files: files.slice(0, 100), total: files.length, fileError,
        source: run?.finishedAt && !fileError ? 'snapshot' : 'unknown' });
    }
    return { number, savedAt: Date.now(), tasks: results };
  }

  function findVersion(projectId, number) {
    if (!number) return;
    const version = projects.list().find((p) => p.id === projectId)?.versions?.find((item) => item.number === number);
    if (!version) throw new Error('프로젝트 버전을 찾을 수 없습니다.');
    return version;
  }

  async function changeVersionFiles(project, draft, leaderTurn) {
    if (!project || draft.revision !== project.revision) throw new Error('프로젝트가 변경되었습니다. 새로고침 후 다시 시도하세요.');
    const versions = project.versions || [];
    const restoring = Boolean(draft.restoreVersion);
    const number = restoring ? draft.restoreVersion : draft.snapshotVersion;
    if (typeof number !== 'string' || !VERSION_RE.test(number)) throw new Error('버전 번호를 확인하세요.');
    const existing = versions.find((item) => item.number === number);
    if (restoring && !existing?.snapshotId) throw new Error('저장된 버전 파일을 찾을 수 없습니다.');
    if (restoring && existing.workspace) {
      if (!fs.statSync(existing.workspace, { throwIfNoEntry: false })?.isDirectory()) throw new Error('버전 작업 폴더를 찾을 수 없습니다.');
      return project;
    }
    if (!restoring && existing) throw new Error('이미 사용 중인 버전 번호입니다.');
    if (draft.plannedTasks && (restoring || !Array.isArray(draft.plannedTasks) || !draft.plannedTasks.length)) {
      throw new Error('새 버전에 적용할 작업을 선택하세요.');
    }
    const goal = existing?.goal || (typeof draft.versionGoal === 'string' && draft.versionGoal.trim()) || project.goal || project.name;
    if (goal.length > 6000) throw new Error('버전 목표를 확인하세요.');
    if (draft.sourceVersion && !versions.some((item) => item.number === draft.sourceVersion)) throw new Error('프로젝트 버전을 찾을 수 없습니다.');
    const snapshotDir = versionFolder(path.join(VERSION_DIR, 'snapshots'), project.id, number);
    const snapshotId = existing?.snapshotId || crypto.randomUUID();
    const source = restoring ? { cwd: path.join(snapshotDir, snapshotId) } : draft.sourceFileRun
      ? { cwd: savedFileRunPath(project, draft.sourceFileRun.id, draft.sourceFileRun.phase) }
      : draft.sourceVersion ? versionPlanSource(project, draft.sourceVersion) : { cwd: project.cwd };
    if (!source.cwd) throw new Error('이 버전에서 이어 작업을 먼저 시작하세요.');
    const destination = restoring
      ? path.join(versionFolder(path.join(VERSION_DIR, 'workspaces'), project.id, number), crypto.randomUUID())
      : path.join(snapshotDir, snapshotId);
    const workspace = restoring ? destination : draft.sourceFileRun || draft.plannedTasks || draft.openWorkspace === true
      ? path.join(versionFolder(path.join(VERSION_DIR, 'workspaces'), project.id, number), crypto.randomUUID()) : '';
    if (copyingVersions.has(project.id)) throw new Error('버전 파일을 처리 중입니다. 잠시 기다려 주세요.');
    copyingVersions.add(project.id);
    const copied = [];
    try {
      copied.push(destination);
      await withGitVersionWorkspace(source.cwd, source.commit, cwd => copyVersion(cwd, destination));
      if (workspace && !restoring) {
        copied.push(workspace);
        await copyVersion(destination, workspace);
      }
      const version = { number, goal, createdAt: Date.now(), ...existing, snapshotId, ...(workspace ? { workspace } : {}) };
      const sourceRun = project.fileRuns?.find(run => run.id === draft.sourceFileRun?.id);
      const sourceTasks = project.tasks.filter(task => sourceRun ? task.id === sourceRun.taskId : (task.version || '') === (draft.sourceVersion || ''));
      const versionResults = restoring || draft.plannedTasks || draft.openWorkspace === true ? undefined
        : await captureVersionResults(project, number, sourceTasks, sourceRun?.id, draft.sourceFileRun?.phase);
      const latest = leaderTurn ? projects.list().find(item => item.id === project.id) : project;
      if (leaderTurn) {
        const basis = versions.find(item => item.number === draft.sourceVersion);
        const currentBasis = latest?.versions?.find(item => item.number === draft.sourceVersion);
        const stamp = item => JSON.stringify([item?.snapshotId, item?.workspace, item?.completedCommit]);
        if (!latest || latest.revision !== project.revision || latest.cwd !== project.cwd || JSON.stringify(latest.execution) !== JSON.stringify(project.execution)
          || stamp(basis) !== stamp(currentBasis) || latest.versions.some(item => item.number === number)) {
          throw new Error('버전 파일 준비 중 프로젝트나 기준 버전이 변경되었습니다. 다시 요청하세요.');
        }
      }
      const tasks = draft.plannedTasks ? [...latest.tasks, ...draft.plannedTasks.map(task => ({
        ...task, version: number, stage: 'planned', termId: '', autoExclude: !leaderTurn,
      }))] : latest.tasks;
      const currentVersions = latest.versions || [];
      return projects.save({ ...latest, tasks, versions: existing ? currentVersions.map(item => item.number === number ? version : item) : [...currentVersions, version] }, { versionResults, leaderTurn });
    } catch (error) {
      for (const directory of copied) await fs.promises.rm(directory, { recursive: true, force: true });
      throw error;
    } finally {
      copyingVersions.delete(project.id);
    }
  }

  const leader = projectLeader(projects, async (project, version, goal, leaderHistory, settings, taskSize, planFirst) => {
    const { agent, account, model, effort } = settings;
    await hub.refreshProjectQuota?.(project);
    const source = version ? versionPlanSource(project, version.number) : { cwd: project.cwd };
    const tasks = require('./project-attention').forPlan(project.tasks,version?.number || '')
      .map(({ id, title, stage, detail, checks, writePaths, termId, lastRun, reviewPaused, launchBlock, reviewStatus, reviewNote, checkResults }) => ({ title, stage,
        ...(reviewNote && {reviewNote:String(reviewNote).slice(0,240)}),
        ...(checkResults?.length && {checksSummary:checkResults.map(r=>r.verdict)}),
        ...(writePaths && { writePaths }), ...(reviewStatus && { reviewStatus }),
        ...(stage === 'planned' && !termId && !lastRun && !launchBlock ? { id, detail, ...(checks && { checks }) } : { detail: detail.slice(0, 400) }),
        blocked: !!(reviewPaused || launchBlock),
      }));
    const draft = { name: project.name, goal, agent, leaderHistory, taskSize, planFirst, decisions:project.decisions,
      wikiContext:require('./project-wiki-context').context(hub,project,{detail:goal}),
      routing:require('./project-auto-model').planCatalog(hub,project),
      refsBlock:hub.projectRefs?.list?.(project.id,version?.number)?.length?hub.projectRefs.promptBlock(project.id,version?.number):'',
      workspaceVersion: version?.number, model, effort,
      leaderVersions: (project.versions || []).map(item => item.number), existingPlan: { goal: version?.goal || project.goal, tasks } };
    if (isProjectApi(agent)) return withGitVersionWorkspace(source.cwd, source.commit, cwd => runProjectApiPlan(hub, settings, { ...draft, cwd }));
    const auth = hub.projectAccounts.resolve(agent, account);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-project-leader-'));
    try {
      return await withGitVersionWorkspace(source.cwd, source.commit, async cwd => {
        await hub.ensureAgySwap(auth);
        const env = { ...hub.cleanEnv(), ...auth.env };
        const prep = await unifiedVault.prepareLaunch(agent, { env, cwd });
        if (prep.blocked) throw new Error(`필수 MCP 준비 실패 · ${requiredMcpMessage(prep.blocked)}`);
        const exe = planExecutable(agent);
        return generatePlan(exe, { ...draft, cwd }, dir, { ...env, ...prep.env }, { launchArgs: prep.extraArgs, harnessState: hub.projectHarness?.get() });
      });
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }, (id,onlyTurnId) => runProjectAutopilot(hub, id,{onlyTurnId}), (project, sourceVersion, number, plannedTasks, turn) => changeVersionFiles(project, {
    revision: project.revision, snapshotVersion: number, sourceVersion, openWorkspace: true,
    versionGoal: turn.prompt, ...(plannedTasks.length ? { plannedTasks } : {}),
  }, turn), settings => isProjectApi(settings.agent) ? projectApiTarget(hub, settings) : hub.projectAccounts.resolve(settings.agent, settings.account),
  settings => projectProviderSummary(hub, settings), (project, task) => projectLeaderActivity(hub, project, task),cursorPlan,versionPlanSource,hub);

  function isInsideProjectsDir(dir) {
    if (!dir || !path.isAbsolute(dir)) return false;
    const resolved = path.resolve(dir).toLowerCase();
    const base = PROJECTS_DIR.toLowerCase();
    return resolved === base || resolved.startsWith(base + path.sep);
  }

  function versionPlanSource(project, number) {
    const version = project?.versions?.find(item => item.number === number);
    if (!version) throw new Error('기준 버전을 찾을 수 없습니다.');
    if (version.snapshotId && !version.workspace) {
      return { cwd: path.join(versionFolder(path.join(VERSION_DIR, 'snapshots'), project.id, number), version.snapshotId) };
    }
    return { cwd: versionWorkspace(project, number), commit: version.snapshotId ? '' : version.completedCommit };
  }

  function ensureProjectDir(dir) {
    if (isInsideProjectsDir(dir)) {
      try { fs.mkdirSync(dir, { recursive: true }); } catch {}
    }
  }

  function assertNoProjectGpu(pids, table) {
    for (const job of hub.gpuQ().snapshot().active) {
      const roots = [job.holderPid, job.childPid, job.requester?.pid, ...(job.holderPids || [])].filter(Boolean);
      if (roots.some((pid) => {
        for (let i = 0; pid && i < 30; i++, pid = table.get(pid)?.ppid) if (pids.has(pid)) return true;
        return false;
      })) throw new Error('Project 터미널의 GPU 작업이 실행 중입니다. 작업이 끝나면 삭제할 수 있습니다.');
    }
  }

  function assertNoOtherSession(projectId, ownPids) {
    const active = new Set(hub.liveSessions().filter((s) => !ownPids.has(s.pid)).map((s) => s.sessionId));
    for (const t of hub.terms.values()) {
      if (t.exited !== null || t.meta.projectTask?.projectId === projectId) continue;
      if (t.meta.projectTask) active.add(hub.projectRecord(t));
      else if (hub.isAgyTerm(t)) active.add(hub.agySessionOf(t));
      else if (hub.isCodexTerm(t)) {
        const args = t.meta.args || [];
        const resume = args.indexOf('resume');
        if (resume >= 0 && recordUuid(args[resume + 1])) active.add(args[resume + 1]);
      }
    }
    if (projects.records(projectId).some((id) => active.has(id))) {
      throw new Error('연결된 대화가 다른 터미널에서 실행 중입니다. 다른 터미널은 그대로 유지했습니다.');
    }
  }

  async function projectStopTargets(termsToClose) {
    if (!termsToClose.length) return [];
    const ptyHostPid = hub.getPtyHostPid();
    const [host, table] = await Promise.all([hub.ptyCall('/info'), hub.procTable()]);
    if (!table || host.pid !== ptyHostPid || !Array.isArray(host.terms)) {
      throw new Error('Project 터미널 소유자를 확인할 수 없습니다.');
    }
    const children = [...table].filter(([, p]) => p.ppid === host.pid).map(([pid]) => pid);
    const processes = await hub.procInfo(children, true);
    const seen = new Set();
    const targets = [];
    for (const term of termsToClose) {
      const hostTerm = host.terms.find((t) => t.id === term.id);
      if (hostTerm && hostTerm.exited !== null) { term.exited = hostTerm.exited; continue; }
      const exe = path.basename(term.meta.cmd || '').toLowerCase();
      if (!hostTerm?.pid && children.some((pid) => !processes.get(pid) && table.get(pid)?.name?.toLowerCase() === exe && hub.pidAlive(pid))) {
        throw new Error(`터미널 ${term.id}의 실행 정보가 일시적으로 확인되지 않습니다. 잠시 후 다시 삭제해 주세요.`);
      }
      let root = verifiedRoot(term, hostTerm, host.pid, processes);
      if (!root && hostTerm && !hostTerm.pid) {
        root = await probeRoot(ownedRoots(term, hostTerm, host.pid, processes), hostTerm.cols, {
          readWidth: async (pid) => (await hub.helperCall({ op: 'read', pid, lines: 1 })).width,
          resize: async (cols) => {
            if (hub.terms.get(term.id) !== term || hub.getPtyHostPid() !== host.pid) throw new Error('종료 대상 터미널이 변경되었습니다.');
            const result = await hub.ptyPost(term.id, '/resize', { id: term.id, cols, rows: hostTerm.rows });
            if (!result?.ok) throw new Error('종료 대상 터미널의 크기를 확인할 수 없습니다.');
          },
          wait: (predicate) => hub.waitFor(predicate, 1800, 180),
        });
      }
      if (!root || seen.has(root.pid)) throw new Error(`터미널 ${term.id}의 실행 프로세스를 확인할 수 없어 자동 종료하지 않았습니다.`);
      seen.add(root.pid);
      targets.push({ term, root });
    }
    assertNoProjectGpu(seen, table);
    return targets;
  }

  async function closeProjectTerminal({ term, root }) {
    const alive = () => {
      if (hub.terms.get(term.id) !== term || hub.getPtyHostPid() !== root.ppid) throw new Error('종료 대상 터미널이 변경되었습니다.');
      return term.exited === null;
    };
    await stopTerminal(term, {
      alive,
      write: (data) => hub.ptyPost(term.id, '/write', { id: term.id, data }),
      wait: (ms) => hub.waitFor(() => !alive(), ms, 100),
      terminate: async () => {
        const [fresh, table] = await Promise.all([hub.procInfo([root.pid], true), hub.procTable()]);
        const current = fresh.get(root.pid);
        if (!alive()) return;
        if (!table || !current || current.start !== root.start || current.exe !== root.exe
          || current.cl !== root.cl || current.ppid !== root.ppid || current.ppid !== hub.getPtyHostPid()
          || /(?:cmd|electron|ChatGPT)\.exe$/i.test(current.exe)) {
          throw new Error(`터미널 ${term.id}가 정상 종료되지 않았습니다. 프로세스를 안전하게 확인할 수 없어 강제 종료하지 않았습니다.`);
        }
        assertNoProjectGpu(new Set([root.pid]), table);
        process.kill(root.pid);
      },
    });
  }

  async function eraseSingleRecord(id, { agentHint = null, fileHint = null, accountEnv = {} } = {}) {
    let doc = index.get(id);
    if (!doc && !fileHint) {
      await hub.refreshIndex();
      doc = index.get(id);
    }
    const fallback = !doc && !fileHint ? hub.transcript(id, 1) : null;
    const agent = doc?.agent || agentHint || fallback?.agent || null;
    const file = doc?.file || fileHint || fallback?.file || null;
    let removed = false;
    if (doc || agent === 'agy' || (agent && file)) {
      removed = await deleteCliRecord({ id, agent, file }, {
        claudeRoot: index.root, agyRoots: index.agyRoot, codexExe: hub.codexExe(),
        env: { ...hub.cleanEnv(), ...accountEnv },
      });
      index.docs.delete(id);
      index.dirty = true;
    }
    projects.hide(id);
    hub.overviewStale();
    return removed;
  }

  async function eraseProject(p, stopRunning) {
    const members = [...hub.terms.values()].filter((t) => t.meta.projectTask?.projectId === p.id);
    const running = members.filter((t) => t.exited === null);
    if (running.length && stopRunning !== true) throw new Error('터미널 종료를 포함해 Project 삭제를 다시 확인하세요.');
    await hub.refreshIndex();
    members.forEach(hub.rememberProjectTerm);
    const targets = await projectStopTargets(running);
    assertNoOtherSession(p.id, new Set(targets.map(({ root }) => root.pid)));
    await Promise.all(targets.map(closeProjectTerminal));
    if (targets.length) await hub.refreshIndex();
    members.forEach(hub.rememberProjectTerm);
    assertNoOtherSession(p.id, new Set());
    const ids = projects.records(p.id);
    let removed = 0;
    try {
    for (const id of ids) {
      const doc = index.get(id);
      const agent = doc?.agent || projects.recordAgent(p.id, id);
      const accountEnv = agent === 'codex' ? hub.projectAccounts.resolve(agent, projects.recordAccount(p.id, id)).env : {};
      if (await eraseSingleRecord(id, { agentHint: agent, fileHint: doc?.file, accountEnv })) removed++;
    }
    projects.remove(p.id, p.revision);
    } catch(error) {
      throw Error(`원본 대화 ${ids.length}개 중 ${removed}개 삭제 후 중단했습니다. 작업 파일은 유지됩니다. ${error.message}`);
    }
    try { require('./project-wiki').remove(baseDir,p.id); }
    catch { console.warn('삭제된 프로젝트의 위키 파일을 정리하지 못했습니다.'); }
    try { fs.rmSync(releaseFile(baseDir, p.id), { force: true }); }
    catch { console.warn('프로젝트 배포 확인 기록을 삭제하지 못했습니다.'); }
    for (const t of members) if (t.exited !== null) hub.forgetTerm(t);
    return removed;
  }

  async function handleProjectRoutes(p, url, req, res, body, send, authed) {
    if (!authed(req, url)) { send(res, 401, { error: 'bad token' }); return true; }
    if (p === '/api/projects/candidates' && ['GET', 'POST'].includes(req.method)) {
      return require('./candidate-routes')(hub,url,req,res,send);
    }
    if (p === '/api/projects/behavior-verification' && ['GET', 'POST'].includes(req.method)) {
      if (req.method === 'POST' && !require('./schedule-api-input').localAccess(req)) {
        send(res, 403, { error: '테스트 실행은 Hub가 설치된 PC에서 시작하세요.' }); return true;
      }
      let input;
      try {
        input = req.method === 'POST' ? await require('./verification-runs').readVerificationBody(req, 4096)
          : Object.fromEntries(url.searchParams);
      } catch (error) { send(res, error.status || 400, { error: error.message }); return true; }
      const project = projects.list().find(item => item.id === input.project);
      const task = project?.tasks.find(item => item.id === input.task);
      if (!task) { send(res, 404, { error: '프로젝트 작업을 찾을 수 없습니다.' }); return true; }
      const taskScope = verificationScope(project,task);
      if (req.method === 'GET') {
        const runs = (hub.verificationRuns?.forTask(project.id,task.id) || []).map(({workspace,...run}) =>
          ({...run, older:earlierVerification(run,taskScope)}));
        const version = project.versions?.find(v => v.number === task.version) || {};
        send(res,200,{runs,taskScope,behavior:behaviorStatus(runs,task,version)});
        return true;
      }
      if (input.taskScope && Object.entries(taskScope).some(([key,value]) => input.taskScope[key] !== value)) {
        send(res,409,{error:'작업 실행 또는 버전이 변경됐습니다. 카드를 다시 여세요.'});
        return true;
      }
      const cwd = task.worktreePath || versionWorkspace(project, task.version);
      if (!cwd || !hub.verifyProjectBehavior) { send(res, 409, { error: '작업 폴더를 먼저 여세요.' }); return true; }
      try {
        const { workspace, ...run } = await hub.verifyProjectBehavior(project.id, task.id, cwd, input,{taskScope});
        send(res, 200, { run });
      } catch (error) {
        if (!error.status) throw error;
        send(res, error.status, { error: error.message });
      }
      return true;
    }
    if (p === '/api/projects/review' && req.method === 'POST') {
      if (!require('./schedule-api-input').localAccess(req)) {
        send(res,403,{error:'Hub PC에서 리뷰를 관리하세요.'}); return true;
      }
      const project = projects.list().find(row => row.id === url.searchParams.get('id'));
      const taskId = url.searchParams.get('task');
      const task = project?.tasks.find(row => row.id === taskId);
      const cwd = task ? task.worktreePath || versionWorkspace(project,task.version) : project?.cwd;
      if (!cwd || taskId && !task) { send(res,404,{error:'작업 폴더를 확인하세요.'}); return true; }
      try {
        const input = await require('./verification-runs').readVerificationBody(req,12000);
        const watch=hub.forgeWatch;
        if(input.action==='unwatch' && watch) {
          watch.configure(project,taskId,cwd,null,false);
          send(res,200,{stopped:true});
          return true;
        }
        const site = await require('./forge').repository(cwd);
        const review=await require('./forge-action')(hub,project,cwd,input.action==='watch'?{action:'inspect'}:input,site);
        if (input.action==='watch') {
          if(review.reviewError)throw Error(review.reviewError);
          if(!watch || !review.commit || review.ref?.commit!==review.commit || review.ref.number!==input.number
            || input.commit!==review.commit || input.base!==review.base || input.branch!==review.branch) throw Error('현재 커밋의 리뷰를 확인하세요.');
          watch.configure(project,taskId,cwd,review,true);
        }
        if(watch) {
          const row=watch.get(project,taskId);
          review.watching=!!row;
          review.watchStale=!!row && (row.commit!==review.commit || row.base!==review.base ||
            row.number!==review.ref?.number || row.branch!==review.branch || row.version!==project.currentVersion);
        }
        send(res,200,review);
      } catch (err) { send(res,409,{error:err.message}); }
      return true;
    }
    if(p==='/api/projects/worktree-status' && req.method==='GET'){
      const project=projects.getProject(url.searchParams.get('id'));
      const task=project?.tasks.find(t=>t.id===url.searchParams.get('task'));
      if(!task?.worktreePath)send(res,404,{error:'작업 폴더를 확인하세요.'});
      else send(res,200,{state:await require('./project-cleanup-status')(hub,project,task)});
      return true;
    }
    if (p === '/api/projects/ci' && ['GET', 'POST'].includes(req.method)) {
      const project = projects.list().find(item => item.id === url.searchParams.get('id'));
      const taskId = url.searchParams.get('task');
      const task = taskId && project?.tasks.find(item => item.id === taskId);
      const cwd = task ? task.worktreePath || versionWorkspace(project, task.version) : project?.cwd;
      if (!cwd || (taskId && !task)) { send(res, 404, { error: '작업 폴더를 찾을 수 없습니다.' }); return true; }
      if (req.method === 'POST') {
        if (!task || !hub.projectCiWatch || !require('./schedule-api-input').localAccess(req)) {
          send(res, 403, { error: '카드의 자동 후속 지시는 Hub가 설치된 PC에서 설정하세요.' }); return true;
        }
        try {
          const input = await require('./verification-runs').readVerificationBody(req, 1024);
          if (typeof input.enabled !== 'boolean') { send(res, 400, { error: '자동 후속 지시 설정을 확인하세요.' }); return true; }
          const watch = await hub.projectCiWatch.configure(project, task, input.commit, input.enabled);
          send(res, 200, { watch });
        } catch (error) {
          if (!error.status) throw error;
          send(res, error.status, { error: error.message });
        }
      } else {
        const result = await require('./project-ci').inspectProjectCi(cwd);
        send(res, 200, { ...result, watch: hub.projectCiWatch?.view(project.id, taskId),
          canWatch: Boolean(task?.worktreePath && hub.projectCiWatch && require('./schedule-api-input').localAccess(req)) });
      }
      return true;
    }

    if (p === '/api/projects/accounts' && req.method === 'GET') {
      const ag = url.searchParams.get('agent');
      if (ag === 'agy' && hub.agySwap.available() && !(hub.agySwap.getFast().accounts || []).length) {
        await hub.agySwap.refresh({ force: false }).catch(() => {});
      }
      send(res, 200, { accounts: hub.projectAccounts.list(ag) });
      return true;
    }

    if (p === '/api/fs/dirs' && req.method === 'GET') {
      const reqPath = (url.searchParams.get('path') || '').trim();
      const workspaceParent = path.resolve(baseDir, '..', '..');
      let cur = reqPath && path.isAbsolute(reqPath) ? path.resolve(reqPath) : workspaceParent;
      if (!fs.statSync(cur, { throwIfNoEntry: false })?.isDirectory()) {
        const up = reqPath ? path.dirname(path.resolve(reqPath)) : '';
        cur = (up && fs.statSync(up, { throwIfNoEntry: false })?.isDirectory()) ? up : (fs.existsSync(workspaceParent) ? workspaceParent : os.homedir());
      }
      const parent = cur !== path.parse(cur).root ? path.dirname(cur) : null;
      const drives = [];
      for (const ch of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
        const drv = `${ch}:\\`;
        try { if (fs.existsSync(drv)) drives.push(drv); } catch {}
      }
      const skipNames = new Set(['$recycle.bin', 'system volume information', 'node_modules', '.git', '__pycache__', '.venv']);
      const dirs = [], files = [];
      try {
        for (const e of fs.readdirSync(cur, { withFileTypes: true })) {
          if (skipNames.has(e.name.toLowerCase())) continue;
          if (e.isDirectory()) {
            if (e.name.startsWith('.')) continue;
            const full = path.join(cur, e.name);
            const subMarkers = [];
            try {
              if (fs.existsSync(path.join(full, '.git'))) subMarkers.push('Git');
              if (fs.existsSync(path.join(full, 'package.json'))) subMarkers.push('Node.js');
              if (fs.existsSync(path.join(full, 'pyproject.toml')) || fs.existsSync(path.join(full, 'requirements.txt'))) subMarkers.push('Python');
            } catch {}
            dirs.push({ name: e.name, path: full, markers: subMarkers });
          } else if (e.isFile() && files.length < 40) files.push(e.name);
        }
        dirs.sort((a, b) => (b.markers.length - a.markers.length) || a.name.localeCompare(b.name, 'ko'));
      } catch {}

      const quickSet = new Map();
      const addQuick = (pStr, label, kind) => {
        if (!pStr || !path.isAbsolute(pStr)) return;
        const norm = path.resolve(pStr);
        const key = norm.toLowerCase();
        if (quickSet.has(key)) return;
        const st = fs.statSync(norm, { throwIfNoEntry: false });
        if (!st?.isDirectory() && norm !== PROJECTS_DIR) return;
        quickSet.set(key, { path: norm, label: label || path.basename(norm) || norm, kind });
      };
      addQuick(workspaceParent, `${path.basename(workspaceParent)} (상위 폴더)`, 'workspace');
      addQuick(PROJECTS_DIR, 'Agent CLI Hub / projects (내부 폴더)', 'internal');
      for (const pr of projects.list()) addQuick(pr.cwd, `${pr.name} (${path.basename(pr.cwd)})`, 'project');
      const rec = index.ready ? index.recent(50, false, '', projects.hidden()) : [];
      for (const r of rec) { if (r.cwd) addQuick(r.cwd, path.basename(r.cwd) || r.cwd, 'recent'); if (quickSet.size >= 14) break; }
      addQuick(os.homedir(), '홈 폴더', 'home');

      const info = inspectWorkspace(cur);
      const targetInfo = reqPath && path.isAbsolute(reqPath) ? inspectWorkspace(path.resolve(reqPath)) : info;
      send(res, 200, {
        host: os.hostname(), current: cur, parent, drives, dirs: dirs.slice(0, 150), files, quick: [...quickSet.values()],
        info: { exists: info.exists, isExistingProject: info.isExistingProject, fileCount: info.fileCount, markers: info.markers },
        targetInfo: { exists: targetInfo.exists, isExistingProject: targetInfo.isExistingProject, fileCount: targetInfo.fileCount, markers: targetInfo.markers, isInternal: isInsideProjectsDir(reqPath || cur) },
      });
      return true;
    }

    if (p === '/api/fs/mkdir' && req.method === 'POST') {
      const b = await body(req);
      const parent = String(b.parent || '').trim();
      const name = String(b.name || '').trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '');
      if (!parent || !path.isAbsolute(parent) || !name) { send(res, 400, { error: '상위 폴더와 새 폴더 이름을 확인하세요.' }); return true; }
      const target = path.join(path.resolve(parent), name);
      try { fs.mkdirSync(target, { recursive: true }); send(res, 200, { ok: true, path: target }); }
      catch (e) { send(res, 400, { error: `폴더를 생성하지 못했습니다: ${e.message}` }); }
      return true;
    }

    if (p === '/api/fs/pick-dir' && req.method === 'POST') {
      const b = await body(req);
      const result = await pickDirectory({ initialPath: b.path, fallbackDir: path.resolve(baseDir, '..', '..'), title: '작업할 프로젝트 폴더를 선택하세요' });
      send(res, 200, { ok: result.ok, path: result.path || null, cancelled: !!result.cancelled, ...(result.error ? { error: result.error } : {}) });
      return true;
    }

    if (p === '/api/fs/open-dir' && req.method === 'POST') {
      const b = await body(req);
      const raw = String(b.path || '').trim();
      const target = raw && path.isAbsolute(raw) ? path.resolve(raw) : '';
      const st = target ? fs.statSync(target, { throwIfNoEntry: false }) : null;
      if (!target || !st || (!st.isDirectory() && !st.isFile())) {
        send(res, 404, { error: '열 폴더를 찾을 수 없습니다.' });
        return true;
      }
      if (process.platform === 'win32') {
        const args = st.isFile() ? [`/select,${target}`] : [target];
        spawn('explorer.exe', args, { detached: true, stdio: 'ignore' }).unref();
      } else if (process.platform === 'darwin') {
        spawn('open', st.isFile() ? ['-R', target] : [target], { detached: true, stdio: 'ignore' }).unref();
      } else {
        spawn('xdg-open', [st.isFile() ? path.dirname(target) : target], { detached: true, stdio: 'ignore' }).unref();
      }
      send(res, 200, { ok: true, path: target });
      return true;
    }

    if (p === '/api/projects/autopilot/complete' && req.method === 'POST') {
      const b = await body(req);
      const project = projects.list().find((x) => x.id === b.projectId);
      const task = project?.tasks.find((x) => x.id === b.taskId);
      if (!project || !task) { send(res, 404, { error: 'Project 작업을 찾을 수 없습니다.' }); return true; }
      if (!project.autopilot && !task.leaderTurnId && !b.force) { send(res, 200, { ok: true, skipped: true, started: [] }); return true; }
      const options = { force: Boolean(b.force), retryMerge: b.retryMerge === true };
      if (b.async) {
        completeAutopilotTask(hub, project.id, task.id, options).catch((e) => console.error('[autopilot-rereview-manual]', project.id, task.id, e?.message || e));
        send(res, 200, { ok: true, queued: true, project: hub.projects.list().find((x) => x.id === project.id) || project });
        return true;
      }
      const autoRes = await completeAutopilotTask(hub, project.id, task.id, options);
      send(res, 200, { ok: true, project: hub.projects.list().find((x) => x.id === project.id) || project, ...autoRes });
      return true;
    }

    if (p === '/api/projects/refs/file' && req.method === 'GET') {
      const pid = url.searchParams.get('projectId') || '';
      const name = url.searchParams.get('name') || '';
      try {
        const version = findVersion(pid, url.searchParams.get('version'));
        const f = hub.projectRefs?.readFile(pid, name, version?.number);
        if (!f) { send(res, 404, { error: '참조 파일을 찾을 수 없습니다.' }); return true; }
        const mime = f.mime.startsWith('text/markdown') ? 'text/plain; charset=utf-8' : f.mime;
        res.writeHead(200, { 'content-type': mime, 'content-disposition': 'inline', 'cache-control': 'no-store', 'content-length': f.buf.length });
        res.end(f.buf);
      } catch (e) { send(res, 400, { error: e.message }); }
      return true;
    }

    if(p==='/api/projects/contract' && req.method==='POST'){
      try{send(res,200,await require('./project-contract')(hub,await body(req)));}
      catch(e){send(res,409,{error:e.code?'명세 경로와 원본 Git 커밋을 확인하세요.':e.message});}
      return true;
    }
    if (p === '/api/projects/refs') {
      if (req.method === 'GET') {
        const pid = url.searchParams.get('projectId') || '';
        try {
          const version = findVersion(pid, url.searchParams.get('version'))?.number;
          const dir = hub.projectRefs.ensureDir(pid, version);
          send(res, 200, { ok: true, dir, files: hub.projectRefs.list(pid, version) });
        } catch (e) { send(res, 400, { error: e.message }); }
        return true;
      }
      if (req.method === 'POST') {
        const b = await body(req);
        try {
          const version = findVersion(b?.projectId, b?.version)?.number;
          if(typeof b.pin==='boolean'){
            const files=hub.projectRefs.pin(b.projectId,b.name,version,b.pin);
            send(res,200,{ok:true,files});
            return true;
          }
          const file = hub.projectRefs.saveFile(b?.projectId, { name: b?.name, text: b?.text, contentBase64: b?.contentBase64 }, version);
          send(res, 200, { ok: true, file, dir: hub.projectRefs.dirOf(b?.projectId, version), files: hub.projectRefs.list(b?.projectId, version) });
        } catch (e) { send(res, 400, { error: e.message }); }
        return true;
      }
      if (req.method === 'DELETE') {
        const b = await body(req);
        try {
          const version = findVersion(b?.projectId, b?.version)?.number;
          const files = hub.projectRefs.deleteFile(b?.projectId, b?.name, version);
          send(res, 200, { ok: true, files });
        } catch (e) { send(res, 400, { error: e.message }); }
        return true;
      }
      send(res, 405, { error: 'method not allowed' });
      return true;
    }

    if (p === '/api/projects/harness') {
      if (req.method === 'GET') {
        send(res, 200, { ok: true, harness: hub.projectHarness.get(), stats: computeHarnessStats(projects.list()) });
        return true;
      }
      if (req.method === 'POST') {
        const b = await body(req);
        const next = b?.action === 'reset'
          ? hub.projectHarness.reset()
          : hub.projectHarness.save({ roles: b?.roles, adapters: b?.adapters });
        send(res, 200, { ok: true, harness: next });
        return true;
      }
      send(res, 405, { error: 'method not allowed' });
      return true;
    }

    if (p === '/api/projects/cli-options' && req.method === 'GET') {
      const { getGflowCliOptions } = require('./gflow-runner');
      const { findPythonScriptExe } = require('./google-benefits');
      const gflowExe = findPythonScriptExe('gflow');
      const gflowEnabled = Boolean(hub.googleBenefits?.getFast?.().cli?.gflow || (gflowExe && gflowExe !== 'gflow' && fs.existsSync(gflowExe)));
      send(res, 200, {
        options: { ...hub.projectCliOptions(), ...(gflowEnabled ? { gflow: getGflowCliOptions(), gflowEnabled: true } : { gflowEnabled: false }) },
        accountPrefs: accountPrefs.get(),
      });
      return true;
    }

    if (p === '/api/account-prefs') {
      if (req.method === 'GET') { send(res, 200, { ok: true, ...accountPrefs.get() }); return true; }
      if (req.method === 'POST') {
        const b = await body(req);
        let prefs;
        try {
          prefs = accountPrefs.save({ account: b.account, agent: b.agent, model: b.model, effort: b.effort, expected: b.expected });
        } catch (error) {
          const changed = error.code === 'PREF_CHANGED';
          send(res, changed ? 409 : 503, { ok:false, error:changed
            ? '다른 화면에서 변경했습니다. 새로고침 후 다시 저장하세요.' : '설정을 저장하지 못했습니다.' });
          return true;
        }
        send(res, 200, { ok:true, ...prefs });
        return true;
      }
      send(res, 405, { error: 'method not allowed' });
      return true;
    }

    if (p === '/api/projects/task-result' && req.method === 'GET') {
      const project = projects.list().find(item => item.id === url.searchParams.get('projectId'));
      const task = project?.tasks.find(item => item.id === url.searchParams.get('taskId'));
      if (!task) { send(res, 404, { error: '프로젝트 작업을 찾을 수 없습니다.' }); return true; }
      const fileRun = project.fileRuns?.find(run => run.id === task.lastRun?.fileRunId);
      const workspace = versionWorkspace(project, task.version);
      const cwd = (workspace === project.cwd && task.worktreePath) || workspace;
      const term = hub.terms.get(task.lastRun?.termId);
      const delivery = term && projectDeliveryResult(hub, term, { includeReply: true });
      const startedAt = term?.meta?.projectDelivery?.at || task.lastRun?.startedAt || fileRun?.startedAt;
      const result = { stage: task.stage, reviewStatus: task.reviewStatus, note: task.reviewNote,
        termId: term?.id, startedAt, responseReceived: Boolean(delivery),
        output: delivery?.text?.slice(0, 6000) || (task.stage !== 'doing' ? task.lastOutput : ''), source: 'unknown', files: [], total: 0 };
      const latest = hub.verificationRuns?.forTask(project.id, task.id)?.[0];
      if (latest) result.verification = { status: latest.status, behavior: latest.criteria.behavior, at: latest.createdAt,
        older: Boolean(startedAt && latest.createdAt < startedAt) || earlierVerification(latest,verificationScope(project,task)) };
      try {
        if (url.searchParams.get('changes') === '1' && fileRun?.finishedAt) {
          const start = savedFileRunPath(project, fileRun.id, 'start');
          const finish = savedFileRunPath(project, fileRun.id, 'finish');
          const files = await compareProjectSnapshots(start, finish);
          Object.assign(result, { source: 'snapshot', files: files.slice(0, 100), total: files.length, snapshotId: fileRun.id });
        } else if (url.searchParams.get('changes') === '1' && cwd) {
          const git = await inspectGit(cwd);
          if (git.ok) {
            const byPath = new Map([...(git.staged || []), ...(git.unstaged || []), ...(git.untracked || [])]
              .map(({ path: file, status }) => [file, { path: file, status }]));
            Object.assign(result, { source: 'working-tree', files: [...byPath.values()].slice(0, 100), total: byPath.size, previewCwd: cwd });
          }
        }
      } catch (error) { result.fileError = error.message; }
      send(res, 200, result);
      return true;
    }

    if (p === '/api/projects/task-result-file' && ['GET', 'HEAD'].includes(req.method)) {
      try {
        const project = projects.list().find(item => item.id === url.searchParams.get('projectId'));
        const taskId = url.searchParams.get('taskId'), runId = url.searchParams.get('run');
        if (!project?.tasks.some(item => item.id === taskId)
          || !project.fileRuns?.some(run => run.id === runId && run.taskId === taskId)) {
          send(res, 404, { error: '카드의 실행 기록을 찾을 수 없습니다.' }); return true;
        }
        const root = codeWorkspace.normalizeRoot(savedFileRunPath(project, runId, 'finish'));
        const { rel, full } = codeWorkspace.assertInsideRoot(root, url.searchParams.get('path'));
        if (!rel || !fs.statSync(full).isFile()) throw new Error('일반 파일만 열 수 있습니다.');
        if (url.searchParams.get('raw') === '1') { await serveArtifact(req, res, full); return true; }
        let kind = artifactKind(full);
        if (kind === 'file') {
          try { codeWorkspace.readWorkspaceFile(root, rel); kind = 'text'; } catch {}
        }
        send(res, 200, { ok: true, kind, name: path.basename(full), path: full, ext: path.extname(full).slice(1).toLowerCase() });
      } catch (error) { send(res, 400, { error: error.message }); }
      return true;
    }

    if (p === '/api/projects/version-release' && req.method === 'GET' && url.searchParams.get('summary') === '1') {
      const project = projects.list().find(item => item.id === url.searchParams.get('projectId'));
      if (!project) send(res,404,{error:'프로젝트를 찾을 수 없습니다.'});
      else send(res,200,{revision:project.revision, versions:releaseSummary(baseDir,project,hub.verificationRuns)});
      return true;
    }
    if (p === '/api/projects/version-release' && ['GET', 'POST'].includes(req.method)) {
      let input;
      if (req.method === 'POST') {
        if (!local(req)) { send(res, 403, { error: '배포 확인은 Hub가 설치된 PC에서 기록하세요.' }); return true; }
        try { input = await require('./verification-runs').readVerificationBody(req, 2048); }
        catch (error) { send(res, error.status || 400, { error: '배포 확인 요청을 읽지 못했습니다.' }); return true; }
        if (typeof input.confirmed !== 'boolean' || !Number.isSafeInteger(input.expectedAt)) {
          send(res, 400, { error: '배포 확인 상태를 확인하세요.' }); return true;
        }
      }
      const project = projects.list().find(item => item.id === url.searchParams.get('projectId'));
      const version = project?.versions?.find(item => item.number === url.searchParams.get('version'));
      if (!version) { send(res, 404, { error: '프로젝트 버전을 찾을 수 없습니다.' }); return true; }
      if (deletingProjects.has(project.id)) { send(res, 409, { error: 'Project 기록을 삭제 중입니다.' }); return true; }
      const checks = project.tasks.filter(task => task.version === version.number).map(task => ({
        id: task.id, status: behaviorStatus(hub.verificationRuns?.forTask(project.id, task.id) || [], task, version),
      }));
      let confirmedAt = 0, warning;
      try { confirmedAt = deployment(baseDir, project, version, input); }
      catch {
        warning = '배포 확인 기록을 처리하지 못했습니다.';
        if (input) { send(res, 500, { error: warning }); return true; }
      }
      if (confirmedAt === null) {
        send(res, 409, { error: '확정 커밋과 배포 확인 상태를 다시 확인하세요.' }); return true;
      }
      send(res, 200, { revision: project.revision, checks, confirmedAt, local: local(req), warning });
      return true;
    }
    if (p === '/api/projects/version-results' && req.method === 'GET') {
      const results = projects.versionResults(url.searchParams.get('projectId'), url.searchParams.get('version'));
      send(res, 200, { results });
      return true;
    }

    if (p === '/api/projects/version-summary' && req.method === 'GET') {
      const project = projects.list().find(item => item.id === url.searchParams.get('projectId'));
      const version = project?.versions?.find(item => item.number === url.searchParams.get('version'));
      if (!version?.baseCommit || version.snapshotId) { send(res, 404, { error: 'Git 기준점이 있는 버전을 찾을 수 없습니다.' }); return true; }
      const options = { cwd: project.cwd, timeout: 6000, windowsHide: true, maxBuffer: 1024 * 1024 };
      try {
        const head = version.completedCommit || (await gitVersion('git', ['rev-parse', 'HEAD'], options)).stdout.trim();
        const [{ stdout }, dirty, baseIncluded] = await Promise.all([
          gitVersion('git', ['diff', '--name-status', '--no-renames', '-z', version.baseCommit, head, '--'], options),
          version.completedCommit ? false : versionDirty(project, head),
          gitVersion('git', ['merge-base', '--is-ancestor', version.baseCommit, head], options).then(() => true, () => false),
        ]);
        const fields = stdout.split('\0');
        const files = [];
        for (let i = 0; i + 1 < fields.length; i += 2) files.push({ status: fields[i], path: fields[i + 1] });
        const tasks = project.tasks.filter(task => task.version === version.number).map(task => {
          return { id: task.id, title: task.title, stage: task.stage, reviewStatus: task.reviewStatus,
            verification: behaviorStatus(hub.verificationRuns?.forTask(project.id, task.id) || [], task, version) };
        });
        send(res, 200, { base: version.baseCommit, head, baseIncluded, dirty,
          tasks, files: files.slice(0, 100), total: files.length,
          ...(version.completedCommit && { savedResults: projects.versionResults(project.id, version.number) }) });
      } catch (error) { send(res, 409, { error: '버전 시작점과 현재 커밋의 변경을 비교하지 못했습니다.' }); }
      return true;
    }

    if (p === '/api/projects/file-snapshots' && req.method === 'GET') {
      const project = projects.list().find((item) => item.id === url.searchParams.get('id'));
      try {
        const directory = savedFileRunPath(project, url.searchParams.get('run'), url.searchParams.get('phase'));
        const entries = await scanVersion(directory);
        send(res, 200, { files: [...entries].filter(([, stamp]) => stamp !== 'dir').map(([name]) => name) });
      } catch (error) { send(res, 400, { error: error.message }); }
      return true;
    }

    const diagramRoute = p === '/api/projects/floorplan/diagram';
    if (diagramRoute && req.method === 'GET') {
      const id = url.searchParams.get('id') || '';
      const format = url.searchParams.get('format') || 'html';
      if (format === 'source') {
        const evidence = await diagramSource(baseDir, id, url.searchParams.get('node') || '');
        send(res, evidence ? 200 : 404, evidence || { error: '파일을 찾을 수 없습니다.' });
      } else {
        const file = diagramFile(baseDir, id, format);
        if (file) await serveArtifact(req, res, file);
        else send(res, 404, { error: '파일을 찾을 수 없습니다.' });
      }
      return true;
    }

    if ((p === '/api/projects/floorplan' && req.method === 'GET') || (diagramRoute && req.method === 'POST')) {
      const pid = url.searchParams.get('id') || '';
      const rawCwd = url.searchParams.get('cwd') || '';
      const proj = pid ? projects.list().find((x) => x.id === pid) : null;
      if (diagramRoute && pid && !proj) {
        send(res, 404, { error: '프로젝트를 찾을 수 없습니다.' });
        return true;
      }
      let temporary;
      try {
        const selection = diagramRoute ? await body(req) : {};
        const session = String(selection?.sessionId || '');
        const termId = String(selection?.termId || (/^term:\d+$/.test(session) ? session.slice(5) : ''));
        const term = termId ? hub.terms?.get(termId) : null;
        const record = session && !session.startsWith('term:') ? index.get(session) : null;
        const version = findVersion(pid, url.searchParams.get('version'));
        const commit = version?.completedCommit || version?.baseCommit;
        let targetDir = diagramRoute ? (proj?.cwd || term?.cwd || record?.cwd || '') : (rawCwd || proj?.cwd || '');
        if (version) {
          targetDir = version.workspace || (version.snapshotId
            ? path.join(versionFolder(path.join(VERSION_DIR, 'snapshots'), pid, version.number), version.snapshotId) : '');
          if (!targetDir && commit) {
            const tempRoot = await fs.promises.realpath(os.tmpdir());
            temporary = await fs.promises.mkdtemp(path.join(tempRoot, 'hub-git-floorplan-'));
            targetDir = path.join(temporary, 'source');
            await fs.promises.mkdir(targetDir);
            const idxFile = path.join(temporary, 'git.index');
            const prefix = targetDir.replace(/\\/g, '/').replace(/\/?$/, '/');
            const options = { cwd: proj.cwd, timeout: 25000, windowsHide: true, env: { ...process.env, GIT_INDEX_FILE: idxFile } };
            await gitVersion('git', ['-c', 'core.quotepath=false', 'read-tree', commit], options);
            await gitVersion('git', ['-c', 'core.quotepath=false', 'checkout-index', '-a', '-f', `--prefix=${prefix}`], options);
          }
        }
        if (!targetDir && !version) throw new Error('분석할 작업 폴더를 찾을 수 없습니다.');
        const floorplan = scanFloorplan(targetDir, { fullGraph: Boolean(diagramRoute) || url.searchParams.get('full') === '1' });
        if (diagramRoute) {
          if (!floorplan.exists || !floorplan.nodes?.length) throw new Error('다이어그램으로 만들 코드가 없습니다.');
          let revision = commit || '';
          let dirty = !!version && !temporary;
          if (!temporary) {
            const opts = { cwd: targetDir, timeout: 3000, windowsHide: true };
            try {
              const top = await gitVersion('git', ['rev-parse', '--show-toplevel'], opts);
              // A non-Git project directory may live inside the ignored Hub repository.
              if (await fs.promises.realpath(top.stdout.trim()) !== await fs.promises.realpath(targetDir)) {
                throw new Error('Project directory is not the Git root');
              }
              const head = await gitVersion('git', ['rev-parse', 'HEAD'], opts);
              revision = head.stdout.trim();
              dirty = true;
              const status = await gitVersion('git', ['status', '--porcelain', '--untracked-files=normal', '--', '.'], opts);
              dirty = !!status.stdout.trim();
            } catch {}
          }
          const artifact = await saveDiagram(baseDir, targetDir, floorplan, {
            title: proj?.name || path.basename(targetDir), commit: revision, dirty,
            locale: selection?.locale, scannedAt: floorplan.scannedAt,
          });
          const key = session && (record || term?.sessionId === session)
            ? session : term ? `term:${term.id}` : '';
          const pinned = key ? !!hub.artifactsMod.pinFile(key, artifact.path, '프로젝트 아키텍처 다이어그램') : false;
          send(res, 200, { ok: true, artifact, pinned });
          return true;
        }
        if (temporary) floorplan.rootDir = `${proj.cwd} @ ${commit.slice(0, 12)}`;
        send(res, 200, { ok: true, floorplan });
      } catch (error) { send(res, 400, { error: error.message }); }
      finally {
        if (temporary) await fs.promises.rm(temporary, { recursive: true, force: true }).catch(() => {});
      }
      return true;
    }

    if (p === '/api/projects/floorplan/report' && req.method === 'POST') {
      const b = await body(req);
      const proj = b.projectId ? projects.list().find((x) => x.id === b.projectId) : null;
      let version;
      try { version = findVersion(b.projectId, b.version); }
      catch (error) { send(res, 400, { error: error.message }); return true; }
      const directory = version ? version.workspace : (b.cwd || proj?.cwd);
      const targetDir = directory ? path.resolve(String(directory)) : '';
      if (!targetDir || !fs.statSync(targetDir, { throwIfNoEntry: false })?.isDirectory()) {
        send(res, 400, { error: '보고서를 저장할 작업 폴더를 찾을 수 없습니다.' });
        return true;
      }
      const rawName = path.basename(String(b.filename || 'FLOORPLAN.md')).replace(/[^a-zA-Z0-9._가-힣-]+/g, '-');
      const fileName = /\.md$/i.test(rawName) ? rawName : `${rawName || 'FLOORPLAN'}.md`;
      const outPath = path.join(targetDir, fileName);
      const content = String(b.content || '').trim();
      if (!content) { send(res, 400, { error: '저장할 보고서 내용이 비어 있습니다.' }); return true; }
      fs.writeFileSync(outPath, content + '\n', 'utf8');
      let pinned = false;
      if (b.sessionId) pinned = !!hub.artifactsMod.pinFile(String(b.sessionId), outPath, `코드 아키텍처 보고서 (${fileName})`);
      send(res, 200, { ok: true, path: outPath, fileName, pinned });
      return true;
    }

    if (p === '/api/projects/subtasks' && req.method === 'POST') {
      const b = await body(req);
      const lockKey = `subtask:${b.projectId || ''}:${b.taskId || ''}`;
      if (isPlanningLocked(lockKey)) { send(res, 409, { error: '작업 흐름을 생성 중입니다. 잠시 기다려 주세요.' }); return true; }
      const project = projects.list().find((x) => x.id === b.projectId);
      const task = project?.tasks.find((x) => x.id === b.taskId);
      if (!project || !task) { send(res, 404, { error: 'Project 작업을 찾을 수 없습니다.' }); return true; }
      const planner = project.execution?.plan;
      if (Object.hasOwn(b, 'expectedPlanner') && JSON.stringify(b.expectedPlanner) !== JSON.stringify(planner || null)) {
        send(res, 409, { error: '설계 실행기가 변경되었습니다. 작업 카드를 다시 열어주세요.' }); return true;
      }
      const api = planner ? isProjectApi(planner.agent) && planner : task.apiExecution;
      const effAgent = planner?.agent || api?.agent || b.agent || task.agent || project.agent || 'codex';
      if (!api && (!projectAgents.includes(effAgent) || (effAgent==='cursor' && !cursorPlan))) { send(res, 400, { error: '하위 작업 설계에 사용할 CLI 또는 API를 확인하세요.' }); return true; }
      const effAccount = planner?.account ?? b.account ?? task.account ?? (effAgent === (project.agent || 'codex') ? project.account : '');
      const effModel = planner?.model ?? b.model ?? (task.model || (effAgent === (project.agent || 'codex') ? project.model : ''));
      const effEffort = planner?.effort ?? b.effort ?? (task.effort || (effAgent === (project.agent || 'codex') ? project.effort : ''));
      const policy=require('./project-auto-model');
      const auto=!planner && !api && !b.model && !b.effort &&
        policy.automatic(project,{agent:effAgent,account:effAccount},task)
        ?{model:'',effort:''}:{};
      await hub.refreshProjectQuota?.(project);
      if (isPlanningLocked(lockKey)) { send(res,409,{error:'이미 하위 작업을 설계 중입니다.'}); return true; }
      const routing=policy.planCatalog(hub,project,task);
      let auth;
      try { if (!api) auth = hub.projectAccounts.resolve(effAgent, effAccount); } catch (e) { send(res, 400, { error: e.message }); return true; }
      planningLocks.set(lockKey, Date.now());
      projectPlanState = { active: true, agent: effAgent, name: task.title, startedAt: Date.now(), stage: '서브 작업 분해 준비 중…', pct: 8, logs: [] };
      const onProgress = (ev) => {
        if (!ev) return;
        if (ev.stage) projectPlanState.stage = ev.stage;
        if (typeof ev.pct === 'number') projectPlanState.pct = Math.max(projectPlanState.pct, Math.min(98, ev.pct));
        if (ev.log) projectPlanState.logs = [...projectPlanState.logs, ev.log].slice(-6);
      };
      let dir;
      try {
        const cwd = versionWorkspace(project, task.version);
        const wikiContext=require('./project-wiki-context').context(hub,project,task);
        if (!cwd || (cwd !== project.cwd && !fs.existsSync(cwd))) throw new Error('버전 작업 폴더를 열어주세요.');
        if (api) {
          onProgress({ stage: '세부 작업과 검증 기준 설계 중…', pct: 30 });
          const { tasks } = await runProjectApiPlan(hub, api, { ...project, cwd, routing, wikiContext }, task);
          projectPlanState.stage = `서브 작업 ${tasks.length}개 생성 완료`;
          projectPlanState.pct = 100;
          send(res, 200, { tasks });
          return true;
        }
        await hub.ensureAgySwap(auth);
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-project-sub-'));
        const exe = planExecutable(effAgent);
        const env = { ...hub.cleanEnv(), ...auth.env };
        const prep = await unifiedVault.prepareLaunch(effAgent, { env, cwd });
        projects.recordVaultRun(project.id, [task.id], 'plan', effAgent, prep.vault);
        if (prep.blocked) throw new Error(`필수 MCP 준비 실패 · ${requiredMcpMessage(prep.blocked)}`);
        const { tasks, sessionId } = await generateSubtasks(exe, { ...project, cwd, routing, wikiContext }, task, dir, { ...env, ...prep.env }, {
          agent: effAgent, model: effModel, effort: effEffort, ...auto, launchArgs: prep.extraArgs, onProgress, harnessState: hub.projectHarness?.get(),
        });
        if (recordUuid(sessionId)) projects.remember([{ projectId: project.id, taskId: task.id, sessionId, agent: effAgent }]);
        projectPlanState.stage = `서브 작업 ${tasks.length}개 생성 완료`;
        projectPlanState.pct = 100;
        send(res, 200, { tasks });
      } catch (e) {
        console.error('[project-subtasks]', effAgent, e.message);
        send(res, 502, { error: e.message || '서브 작업을 생성하지 못했습니다.' });
      } finally {
        planningLocks.delete(lockKey);
        projectPlanState.active = planningLocks.size > 0;
        if (dir) try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
      }
      return true;
    }

    if (p === '/api/projects/leader' && ['GET', 'POST', 'PUT'].includes(req.method)) {
      const input = req.method === 'GET' ? { projectId: url.searchParams.get('projectId'), since:url.searchParams.get('since'), receipt:url.searchParams.get('receipt'), version:url.searchParams.get('version')||'', compact:url.searchParams.get('compact')==='1', delta:url.searchParams.get('delta')==='1' } : await body(req);
      const { status, ...result } = await leader(req.method, input);
      send(res, status, result);
      return true;
    }

    if (p === '/api/projects/plan/status' && req.method === 'GET') {
      const st = projectPlanState;
      send(res, 200, { active: !!st.active, agent: st.agent || '', name: st.name || '', stage: st.stage || '', pct: st.pct || 0, elapsedMs: st.startedAt ? Date.now() - st.startedAt : 0, logs: st.logs || [], reviewChanges: true, newVersionPlan: true, sourceVersionPlan: true, executionTargets: true, cursorPlan });
      return true;
    }

    if (p === '/api/projects/plan/cancel' && req.method === 'POST') {
      const b = await body(req);
      const lockKey = b.projectId ? `plan:${b.projectId}` : (b.name ? `plan:${String(b.name).trim()}` : '');
      let cancelled = 0;
      for (const [k, run] of activePlanRuns.entries()) {
        if (!lockKey || k === lockKey) {
          run.controller?.abort();
          activePlanRuns.delete(k);
          planningLocks.delete(k);
          cancelled++;
        }
      }
      projectPlanState.active = planningLocks.size > 0;
      send(res, 200, { ok: true, cancelled });
      return true;
    }

    if (p === '/api/projects/plan' && req.method === 'POST') {
      const input = await body(req);
      let planner;
      try {
        const configured = input.execution === undefined ? null
          : require('./project-execution-settings').executionSettings(input.execution, cleanProjectApi).plan;
        planner = configured || (isProjectApi(input.agent) ? cleanProjectApi(input) : null);
      } catch (e) { send(res, 400, { error: e.message }); return true; }
      const b = { ...input, ...planner, leaderHistory: undefined };
      if(!planner && input.autoModel===true)Object.assign(b,{model:'',effort:''});
      const useApi = isProjectApi(b.agent);
      if (b.taskSize !== undefined && !require('./project-checks').sizes.includes(b.taskSize)) {
        send(res, 400, { error: '작업 크기를 확인하세요.' });
        return true;
      }
      const lockKey = `plan:${b.projectId || (typeof b.name === 'string' ? b.name.trim() : '')}`;
      if ((!useApi && (!projectAgents.includes(b.agent) || (b.agent==='cursor' && !cursorPlan))) || typeof b.goal !== 'string' || !b.goal.trim() || b.goal.length > 6000
        || typeof b.name !== 'string' || !b.name.trim() || b.name.length > 120 || typeof b.cwd !== 'string' || !b.cwd.trim() || b.cwd.length > 1000) {
        send(res, 400, { error: 'Project 이름, 작업 폴더, 목표 및 설계에 사용할 CLI·API를 확인하세요.' });
        return true;
      }
      const existing = b.projectId ? projects.list().find((pr) => pr.id === b.projectId) : null;
      if (b.projectId && (!existing || existing.cwd !== b.cwd)) {
        send(res, 409, { error: '프로젝트 또는 작업 폴더가 변경되었습니다. 후속 작업 설계를 다시 열어주세요.' });
        return true;
      }
      const worker=existing || input;
      await hub.refreshProjectQuota?.(worker);
      b.wikiContext=existing ? require('./project-wiki-context').context(hub,existing,{detail:b.goal}) : '';
      b.routing=require('./project-auto-model').planCatalog(hub,worker);
      const version = b.projectVersion && existing?.versions?.find((x) => x.number === b.projectVersion);
      if (b.projectVersion && !version) { send(res, 400, { error: '프로젝트 버전을 찾을 수 없습니다.' }); return true; }
      let cwd = existing ? versionWorkspace(existing, b.projectVersion) : b.cwd;
      let sourceCommit;
      if (b.newVersionPlan === true && b.sourceVersion) {
        try { ({ cwd, commit: sourceCommit } = versionPlanSource(existing, b.sourceVersion)); }
        catch (error) { send(res, 400, { error: error.message }); return true; }
        if (!fs.existsSync(cwd)) { send(res, 409, { error: '기준 버전의 작업 폴더가 없습니다.' }); return true; }
      }
      if (!cwd || (version?.snapshotId && !fs.existsSync(cwd))) { send(res, 409, { error: '버전 작업 폴더를 열어주세요.' }); return true; }
      const reviewChanges = !!existing && b.reviewChanges === true;
      const newVersionPlan = reviewChanges && b.newVersionPlan === true;
      const draft = existing ? { ...b, cwd, decisions:existing.decisions, reviewChanges, existingPlan: {
        goal: version?.goal || existing.goal,
        ...(version ? { version: version.number } : {}),
        tasks: existing.tasks
          .filter(task => reviewChanges ? (task.version || '') === (b.sourceVersion || version?.number || '') : !version || task.version === version.number)
          .slice(-40)
          .map(({ id, title, stage, detail, checks, writePaths, termId, lastRun }) => ({
            ...(writePaths && { writePaths }),
            title, stage, ...(reviewChanges && !newVersionPlan && stage === 'planned' && !termId && !lastRun ? { id, detail, ...(checks && { checks }) } : {}),
          })),
      } } : { ...b, reviewChanges };
      let auth;
      if (!useApi) {
        try { auth = hub.projectAccounts.resolve(b.agent, b.account); } catch (e) { send(res, 400, { error: e.message }); return true; }
      }

      const selection=b.routing ? {autoSelection:{agent:b.routing.agent,available:!!b.routing.options.length}} : {};
      const sig = JSON.stringify([b.routing,b.projectId || '', b.name.trim(), cwd, sourceCommit || '', b.goal.trim(), b.taskSize || 'auto', b.agent, useApi ? planner.serverId : b.account || '', b.model || '', b.effort || '', b.projectVersion || '', b.sourceVersion || '', reviewChanges, newVersionPlan, reviewChanges ? existing.revision : '']);
      const priorRun = activePlanRuns.get(lockKey);
      if (priorRun) {
        if (priorRun.sig === sig) {
          try {
            const tasks = await priorRun.promise;
            send(res, 200, { tasks,...selection });
          } catch (e) {
            send(res, 502, { error: e.message || '작업 흐름을 생성하지 못했습니다.' });
          }
          return true;
        }
        priorRun.controller.abort();
        activePlanRuns.delete(lockKey);
        planningLocks.delete(lockKey);
      }

      const controller = new AbortController();
      planningLocks.set(lockKey, Date.now());
      projectPlanState = { active: true, agent: b.agent, name: b.name.trim(), startedAt: Date.now(), stage: useApi ? 'API 준비 중…' : 'CLI 준비 중…', pct: 8, logs: [] };
      const onProgress = (ev) => {
        if (!ev || controller.signal.aborted) return;
        if (ev.stage) projectPlanState.stage = ev.stage;
        if (typeof ev.pct === 'number') projectPlanState.pct = Math.max(projectPlanState.pct, Math.min(98, ev.pct));
        if (ev.log) projectPlanState.logs = [...projectPlanState.logs, ev.log].slice(-6);
      };
      let dir;
      const runPromise = withGitVersionWorkspace(cwd, sourceCommit, async sourceCwd => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-project-plan-'));
        if (useApi) {
          const { tasks } = await runProjectApiPlan(hub, planner, { ...draft, cwd: sourceCwd,
            agent: undefined, account: '', model: '', effort: '' }, null, { onProgress, signal: controller.signal, runCwd: dir });
          projectPlanState.stage = `작업 ${tasks.length}개 생성 완료`;
          projectPlanState.pct = 100;
          return tasks;
        }
        await hub.ensureAgySwap(auth);
        const exe = planExecutable(b.agent);
        const env = { ...hub.cleanEnv(), ...auth.env };
        const prep = await unifiedVault.prepareLaunch(b.agent, { env, cwd: fs.existsSync(sourceCwd) ? sourceCwd : undefined });
        if (prep.blocked) throw new Error(`필수 MCP 준비 실패 · ${requiredMcpMessage(prep.blocked)}`);
        const at = Date.now();
        const { tasks, sessionId } = await generatePlan(exe, { ...draft, cwd: sourceCwd }, dir, { ...env, ...prep.env }, {
          launchArgs: prep.extraArgs, onProgress, signal: controller.signal, harnessState: hub.projectHarness?.get(),
        });
        projectPlanState.stage = `작업 ${tasks.length}개 생성 완료`;
        projectPlanState.pct = 100;
        const now = Date.now();
        for (const [key, record] of pendingPlanRecords) if (record.expires <= now) pendingPlanRecords.delete(key);
        const record = { sessionId: recordUuid(sessionId) ? sessionId : '', agent: b.agent, vault: prep.vault, at, expires: now + 60 * 60_000 };
        for (const task of tasks) pendingPlanRecords.set(task.id, record);
        return tasks;
      });
      activePlanRuns.set(lockKey, { sig, promise: runPromise, controller });

      try {
        const tasks = await runPromise;
        send(res, 200, { tasks,...selection });
      } catch (e) {
        console.error('[project-plan]', b.agent, e.message);
        send(res, 502, { error: e.message || '작업 흐름을 생성하지 못했습니다. 선택한 실행기 설정을 확인하고 다시 시도하세요.' });
      } finally {
        if (activePlanRuns.get(lockKey)?.controller === controller) {
          activePlanRuns.delete(lockKey);
          planningLocks.delete(lockKey);
        }
        projectPlanState.active = planningLocks.size > 0;
        if (dir) try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
      }
      return true;
    }

    if (p === '/api/projects/task-chat-status' && req.method === 'GET') {
      const id = url.searchParams.get('projectId');
      const chats = projects.allSubChats(id,true);
      const states = Object.entries(chats).flatMap(([taskId, list]) => {
        const active = taskChatActive.get(`${id}:${taskId}`);
        return list.flatMap(chat => {
          const message = chat.messages.at(-1);
          const state = active?.chatId === chat.id ? 'running'
            : chat.messages.some(unresolvedSubChatTurn) ? 'unconfirmed'
            : message?.error ? 'failed' : message?.role === 'assistant' ? 'reply' : '';
          return state ? [{ taskId, chatId: chat.id, state, ts: message?.ts }] : [];
        });
      });
      send(res, 200, { states });
      return true;
    }

    if (p === '/api/projects/task-chat') {
      const chatSnapshot = (projectId, taskId, active) => projects.listSubChats(projectId, taskId).map(chat => {
        const messages = chat.messages.map(message => {
          const turn = message.turn;
          if (!turn || !['accepted', 'running'].includes(turn.state) || (active?.requestId === turn.id && active.chatId === chat.id)) return message;
          return { ...message, turn: { ...turn, state: 'unconfirmed' } };
        });
        return { ...chat, messages };
      });
      const receiptState = (receipt, id, active) => receipt && {
        ...receipt, state: unresolvedSubChatTurn({ turn: receipt }) && active?.requestId !== id ? 'unconfirmed' : receipt.state,
      };
      if (req.method === 'GET') {
        const projectId = url.searchParams.get('projectId') || '';
        const taskId = url.searchParams.get('taskId') || '';
        const act = taskChatActive.get(`${projectId}:${taskId}`) || null;
        const requestId = url.searchParams.get('requestId') || '';
        const tag = projects.chatTag?.(projectId, taskId, requestId, act);
        if (tag && url.searchParams.get('since') === tag) {
          send(res, 200, { unchanged: true, tag, elapsedMs: act ? Date.now() - act.startedAt : 0 });
          return true;
        }
        const receipt = /^[a-f0-9]{32}$/.test(requestId) ? projects.subChatReceipt(projectId, taskId, requestId) : null;
        send(res, 200, { tag, chats: chatSnapshot(projectId, taskId, act), vaultRuns: projects.vaultRuns(projectId, taskId),
          ...(receipt && { receipt: receiptState(receipt, requestId, act) }),
          messageActions: true, requestReceipts: true, isolatedBranches: true, managedWorkspaces: true, confirmTurns: true,
          active: act ? { ...act, elapsedMs: Date.now() - act.startedAt } : null });
        return true;
      }
      if (req.method === 'DELETE') {
        const b = await body(req);
        const chat = projects.listSubChats(b.projectId, b.taskId).find(item => item.id === b.chatId);
        if (chat?.messages.some(unresolvedSubChatTurn) || chat?.isolation && !chat.isolation.closed) {
          send(res, 409, { error: '미확인 실행을 확인하거나 격리 폴더를 정리한 뒤 채팅을 삭제하세요.' }); return true;
        }
        if (taskChatActive.get(`${b.projectId}:${b.taskId}`)?.chatId === b.chatId) {
          send(res, 409, { error: '응답을 생성 중인 채팅은 삭제할 수 없습니다.' }); return true;
        }
        const removed = projects.deleteSubChat(b.projectId, b.taskId, b.chatId);
        send(res, 200, { ok: removed, chats: projects.listSubChats(b.projectId, b.taskId) });
        return true;
      }
      if (req.method === 'PATCH') {
        const b = await body(req);
        const chat = projects.listSubChats(b.projectId, b.taskId).find(item => item.id === b.chatId);
        const title = typeof b.title === 'string' ? b.title.trim() : '';
        if (!chat || !title || title.length > 120) { send(res, 400, { error: '채팅 이름을 1~120자로 입력하세요.' }); return true; }
        if (taskChatActive.get(`${b.projectId}:${b.taskId}`)?.chatId === b.chatId) {
          send(res, 409, { error: '응답을 생성 중인 채팅은 이름을 바꿀 수 없습니다.' }); return true;
        }
        const saved = projects.saveSubChat(b.projectId, b.taskId, { ...chat, title });
        send(res, 200, { chat: saved, chats: projects.listSubChats(b.projectId, b.taskId) });
        return true;
      }
      if (req.method === 'POST') {
        const b = await body(req);
        const project = projects.list().find((x) => x.id === b.projectId);
        const task = project?.tasks.find((x) => x.id === b.taskId);
        if (!project || !task) { send(res, 404, { error: 'Project 작업을 찾을 수 없습니다.' }); return true; }
        const actKey = `${project.id}:${task.id}`;
        const active = taskChatActive.get(actKey);
        const requestId = b.requestId ?? crypto.randomUUID().replaceAll('-', '');
        if (typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId)) {
          send(res, 400, { error: '요청 ID가 올바르지 않습니다.' }); return true;
        }
        const existingChats = projects.listSubChats(project.id, task.id);
        const previous = b.requestId && projects.subChatReceipt(project.id, task.id, requestId);
        if (previous) {
          const chats = chatSnapshot(project.id, task.id, active);
          send(res, 200, { ok: true, chat: chats.find(item => item.id === previous.chatId), chats,
            receipt: receiptState(previous, requestId, active) });
          return true;
        }
        if (active || subChatWorkspaceLocks.has(actKey)) { send(res, 409, { error: '이 태스크의 서브 개발 응답을 생성 중입니다. 잠시 기다려 주세요.' }); return true; }
        let chat = b.chatId ? existingChats.find((c) => c.id === b.chatId) : null;
        if (b.chatId && !chat) { send(res, 404, { error: '서브 개발 채팅을 찾을 수 없습니다.' }); return true; }
        const versionCwd = versionWorkspace(project, task.version);
        const taskCwd = (versionCwd === project.cwd && task.worktreePath) || versionCwd;
        if (b.confirmTurn) {
          const turn = chat?.messages.find(message => message.turn?.id === b.confirmTurn && unresolvedSubChatTurn(message))?.turn;
          if (!turn) { send(res, 409, { error: '확인할 실행 기록이 변경되었습니다.' }); return true; }
          Object.assign(turn, { state: 'checked', finishedAt: new Date().toISOString() });
          const saved = projects.saveSubChat(project.id, task.id, chat);
          send(res, 200, { chat: saved, chats: chatSnapshot(project.id, task.id, active) });
          return true;
        }
        if (!b.branchFrom && projects.hasUnconfirmedSubChat(project.id, task.id)) {
          send(res, 409, { error: '이 카드의 미확인 실행이 끝났는지 확인한 뒤 계속하세요.' }); return true;
        }
        if (!b.branchFrom && hub.isProjectTaskStarting?.(project.id, task.id)) {
          send(res, 409, { error: '메인 작업을 시작하는 중입니다. 잠시 기다려 주세요.' }); return true;
        }
        if (b.closeWorkspace) {
          if (!chat?.isolation || chat.isolation.closed) {
            send(res, 404, { error: '정리할 격리 폴더가 없습니다.' }); return true;
          }
          const folder = chat.isolation.workspace;
          const inUse = [...(hub.terms?.values() || [])].some(term => {
            if (term.exited !== null || !term.cwd) return false;
            const rel = path.relative(folder, term.cwd);
            return !path.isAbsolute(rel) && !rel.split(path.sep).includes('..');
          });
          if (inUse) {
            send(res, 409, { error: '열린 터미널이 격리 폴더를 사용 중입니다.' }); return true;
          }
          subChatWorkspaceLocks.add(actKey);
          try {
            const isolation = await closeSubChatWorkspace(chat.isolation, path.join(VERSION_DIR, 'subchats', project.id));
            const chats = projects.closeSubChatWorkspace(project.id, task.id, isolation);
            send(res, 200, { chat: chats.find(item => item.id === chat.id), chats });
          } catch (error) { send(res, 409, { error: error.message }); }
          finally { subChatWorkspaceLocks.delete(actKey); }
          return true;
        }
        if (chat?.isolation?.closed && !b.branchFrom) {
          send(res, 409, { error: '정리된 격리 채팅입니다. 새 채팅에서 이어가세요.' }); return true;
        }
        if (b.applyBranch) {
          if (!chat?.isolation || !taskCwd) { send(res, 400, { error: '적용할 격리 분기를 찾을 수 없습니다.' }); return true; }
          subChatWorkspaceLocks.add(actKey);
          try {
            const head = await applySubChatWorkspace(chat.isolation, taskCwd);
            const saved = projects.saveSubChat(project.id, task.id, { ...chat, isolation: { ...chat.isolation, appliedHead: head } });
            send(res, 200, { chat: saved, chats: projects.listSubChats(project.id, task.id) });
          } catch (error) { send(res, 409, { error: error.message }); }
          finally { subChatWorkspaceLocks.delete(actKey); }
          return true;
        }
        if (b.branchFrom) {
          const { index: position, ts, edit } = b.branchFrom;
          const message = Number.isInteger(position) && position >= 0 ? chat?.messages[position] : null;
          if (!message || message.ts !== ts || message.error || (edit && message.role !== 'user')) {
            send(res, 409, { error: '원본 메시지가 바뀌었습니다. 다시 열어주세요.' }); return true;
          }
          const id = crypto.randomUUID();
          let isolated;
          if (b.branchFrom.isolated) {
            subChatWorkspaceLocks.add(actKey);
            try {
              if (!taskCwd) throw new Error('이 작업의 버전 또는 격리 작업 폴더를 열어주세요.');
              const source = chat.isolation?.closed ? taskCwd : chat.cwd || taskCwd;
              isolated = await createSubChatWorkspace(source, path.join(VERSION_DIR, 'subchats', project.id), id, taskCwd);
            } catch (error) { send(res, 409, { error: error.message }); return true; }
            finally { subChatWorkspaceLocks.delete(actKey); }
          }
          const workspace = isolated || (chat.isolation?.closed ? { isolation: null, cwd: taskCwd } : {});
          const branch = projects.saveSubChat(project.id, task.id, {
            ...chat, ...workspace, id, title: `${chat.title.slice(0, 105)} · ${edit ? '수정' : '분기'}`,
            sessionId: '', createdAt: Date.now(), messages: chat.messages.slice(0, position + (edit ? 0 : 1))
              .map(({ turn, ...message }) => message),
          });
          send(res, 200, { ok: true, chat: branch, chats: projects.listSubChats(project.id, task.id) });
          return true;
        }
        const failed = chat?.messages.at(-1);
        const failedPrompt = chat?.messages.at(-2);
        if (b.retryTs && (!failed?.error || failed.ts !== b.retryTs || failedPrompt?.role !== 'user')) {
          send(res, 409, { error: '최신 실패 응답을 새로고침한 뒤 다시 시도하세요.' }); return true;
        }
        const prompt = b.retryTs ? failedPrompt.text : String(b.prompt || '').trim();
        if (!prompt || prompt.length > 12000) { send(res, 400, { error: '메시지를 1~12,000자로 입력하세요.' }); return true; }
        const harnessState = hub.projectHarness.get();
        const resolved = resolveTaskConfig(project, task, harnessState,{hub});
        const effAgent = b.agent || chat?.agent || resolved.agent || 'codex';
        if (!['claude', 'codex', 'agy'].includes(effAgent)) { send(res, 400, { error: '서브 개발 채팅은 Claude Code, Codex, Antigravity를 지원합니다.' }); return true; }
        const effAccount = b.account ?? chat?.account ?? (effAgent === resolved.agent ? resolved.account : (effAgent === (project.agent || 'codex') ? project.account : ''));
        const effModel = b.model ?? chat?.model ?? (effAgent === resolved.agent ? resolved.model : (effAgent === (project.agent || 'codex') ? project.model : ''));
        const effEffort = b.effort ?? chat?.effort ?? (effAgent === resolved.agent ? resolved.effort : (effAgent === (project.agent || 'codex') ? project.effort : ''));
        let auth;
        try { auth = hub.projectAccounts.resolve(effAgent, effAccount); } catch (e) { send(res, 400, { error: e.message }); return true; }

        ensureProjectDir(project.cwd);
        const workCwd = chat?.isolation ? chat.cwd : taskCwd;
        if (!workCwd || !fs.statSync(workCwd, { throwIfNoEntry: false })?.isDirectory()) {
          send(res, 409, { error: '이 작업의 버전 또는 격리 작업 폴더를 열어주세요.' }); return true;
        }
        const lastCwd = chat?.cwd || (chat?.sessionId && index.get(chat.sessionId)?.cwd);
        if (chat && (chat.agent !== effAgent || (chat.account || '') !== (effAccount || '')
          || (lastCwd && path.relative(workCwd, lastCwd) !== '') || (chat.sessionId && !lastCwd && workCwd !== project.cwd))) {
          send(res, 409, { error: 'CLI 계정 또는 작업 폴더가 다른 대화입니다. 새 채팅으로 시작하세요.' }); return true;
        }
        const nowIso = new Date().toISOString();
        const history = chat?.messages || [];
        chat = chat
          ? { ...chat, agent: effAgent, account: effAccount || '', model: effModel || '', effort: effEffort || '' }
          : { id: crypto.randomUUID(), title: prompt.split(/\r?\n/)[0].slice(0, 48) || `서브 채팅 #${existingChats.length + 1}`, agent: effAgent, account: effAccount || '', model: effModel || '', effort: effEffort || '', sessionId: '', createdAt: Date.now(), messages: [] };
        chat.cwd = workCwd;
        const receipt = { id: requestId, state: 'accepted' };
        chat.messages = [...history, { role: 'user', text: prompt, ts: nowIso, turn: receipt }];
        projects.saveSubChat(project.id, task.id, chat);

        const actState = { chatId: chat.id, requestId, agent: effAgent, stage: 'CLI 실행 준비 중…', startedAt: Date.now(), logs: [] };
        taskChatActive.set(actKey, actState);
        let resTurn, savedChat;
        try {
          const exe = effAgent === 'agy' ? hub.agyExe() : effAgent === 'claude' ? 'claude.exe' : hub.codexExe();
          await hub.ensureAgySwap(auth);
          const env = { ...hub.cleanEnv(), ...auth.env };
          const prep = await unifiedVault.prepareLaunch(effAgent, { env, cwd: workCwd, resume: !!chat.sessionId });
          projects.recordVaultRun(project.id, [task.id], 'subchat', effAgent, prep.vault);
          if (prep.blocked) throw new Error(`필수 MCP 준비 실패 · ${requiredMcpMessage(prep.blocked)}`);
          receipt.state = 'running';
          projects.saveSubChat(project.id, task.id, chat);
          resTurn = await runTaskSubChatTurn({
            exe, agent: effAgent, cwd: workCwd, env: { ...env, ...prep.env }, launchArgs: prep.extraArgs,
            model: effModel, effort: effEffort, sessionId: chat.sessionId, prompt, project, task, harnessState, history,
            refsBlock: hub.projectRefs?.promptBlock ? hub.projectRefs.promptBlock(project.id, task.version) : '',
            onProgress: (ev) => {
              if (ev?.stage) actState.stage = ev.stage;
              if (ev?.log) actState.logs = [...actState.logs, ev.log].slice(-5);
              if (typeof ev?.reply === 'string') actState.reply = ev.reply;
              if (ev?.sessionId && !chat.sessionId) {
                chat.sessionId = ev.sessionId;
                projects.saveSubChat(project.id, task.id, chat);
              }
            },
          });
          if (resTurn.sessionId) chat.sessionId = resTurn.sessionId;
          Object.assign(receipt, { state: 'completed', finishedAt: new Date().toISOString() });
          chat.messages = [...chat.messages, { role: 'assistant', text: resTurn.reply, ts: new Date().toISOString() }];
          savedChat = projects.saveSubChat(project.id, task.id, chat);
        } catch (e) {
          Object.assign(receipt, { state: 'failed', finishedAt: new Date().toISOString() });
          chat.messages = [...chat.messages, { role: 'assistant', text: e.message, error: e.message, ts: new Date().toISOString() }];
          const savedChat = projects.saveSubChat(project.id, task.id, chat);
          send(res, 502, { ok: false, error: e.message, chat: savedChat, chats: projects.listSubChats(project.id, task.id) });
          return true;
        } finally {
          taskChatActive.delete(actKey);
        }
        let tokens;
        try {
          if (chat.sessionId) {
            const doc = index.get(chat.sessionId);
            if (doc?.file) await index.updateFile(doc.file).catch(() => {});
            projects.remember([{ projectId: project.id, taskId: task.id, sessionId: chat.sessionId, agent: effAgent, accountId: effAccount || 'default', tokens: resTurn.tokens || index.get(chat.sessionId)?.tokens }]);
          }
          tokens = projects.tokenSummary(project.id, (sid) => index.get(sid)?.tokens);
        } catch (error) { console.warn('[project-task-chat] token bookkeeping failed:', error.name); }
        send(res, 200, { ok: true, chat: savedChat, chats: projects.listSubChats(project.id, task.id), tokens });
        return true;
      }
    }

    if (p === '/api/projects/resources' && req.method === 'POST') {
      const b = await body(req);
      if (!b.projectId) { send(res, 400, { ok: false, error: 'projectId가 필요합니다.' }); return true; }
      const saved = projects.saveResources(String(b.projectId), b.resources);
      send(res, 200, { ok: true, resources: saved });
      return true;
    }

    if (p === '/api/projects/lifecycle' && req.method==='POST') {
      const {id,revision,action}=await body(req);
      try {
        if(deletingProjects.has(id))throw Error('프로젝트 삭제 중입니다.');
        const project=projects.lifecycle(id,revision,action);
        hub.publishEvent?.('projects',{projectId:id});
        send(res,200,{project});
      } catch(error) { send(res,409,{error:error.message}); }
      return true;
    }
    if (p === '/api/projects') {
      if (req.method === 'GET') {
        const pairs = [...hub.terms.values()].filter(t => t.meta?.projectTask).map(t => hub.projectTermRecord(t));
        const selected = url.searchParams.get('board');
        const list = projects.board(pairs, sid => index.get(sid)?.tokens,
          selected === '' ? projects.list()[0]?.id || '.' : selected);
        for (const pr of list) {
          pr.sessionRuns = projectSessionRuns(hub, pr, pr.sessionRuns);
          if (pr.summaryOnly) continue;
          for (const task of pr.tasks) {
            const runs = hub.verificationRuns?.forTask?.(pr.id,task.id);
            if (!runs?.length) continue;
            const version = pr.versions?.find(v => v.number === task.version) || {};
            task.behavior = behaviorStatus(runs, task, version);
          }
        }
        const board = { projects: list, defaultCwd: PROJECTS_DIR, harness: hub.projectHarness.get() };
        send(res, 200, remoteRows(board,'projects:'+selected,['projects'],url.searchParams.get('rows')));
        return true;
      }
      if (req.method === 'DELETE') {
        const b = await body(req);
        const project = projects.list().find((pr) => pr.id === b.id);
        if (!project || project.revision !== b.revision) { send(res, 409, { error: 'Project가 변경되었습니다. 새로고침 후 다시 삭제하세요.' }); return true; }
        if (deletingProjects.has(project.id)) { send(res, 409, { error: 'Project 기록을 삭제 중입니다.' }); return true; }
        if (copyingVersions.has(project.id)) { send(res, 409, { error: '버전 파일을 처리 중입니다. 잠시 기다려 주세요.' }); return true; }
        deletingProjects.add(project.id);
        try { send(res, 200, { removed: await eraseProject(project, b.stopRunning) }); }
        catch (e) { send(res, 409, { error: e.message }); }
        finally { deletingProjects.delete(project.id); }
        return true;
      }
      if (req.method === 'POST') {
        try {
          const draft = await body(req);
          if (deletingProjects.has(draft.id)) { send(res, 409, { error: 'Project 기록을 삭제 중입니다.' }); return true; }
          const previous = draft.id && projects.list().find((pr) => pr.id === draft.id);
          if (draft.snapshotVersion || draft.restoreVersion) {
            const project = await changeVersionFiles(previous, draft);
            hub.overviewStale?.();
            send(res, 200, { project, autoStarted: [] });
            return true;
          }
          if (draft.editVersionGoal) {
            const version = previous?.versions?.find((item) => item.number === draft.editVersionGoal);
            if (!version) throw new Error('프로젝트 버전을 찾을 수 없습니다.');
            const project = projects.save({ ...previous, revision: draft.revision,
              versions: previous.versions.map((item) => item === version ? { ...item, goal: draft.versionGoal } : item) });
            send(res, 200, { project, autoStarted: [] });
            return true;
          }
          if (draft.finalizeVersion) {
            const version = previous?.versions?.find((x) => x.number === draft.finalizeVersion);
            if (!version) throw new Error('프로젝트 버전을 찾을 수 없습니다.');
            if (version.completedCommit) { send(res, 200, { project: previous, autoStarted: [] }); return true; }
            const versionTasks = previous.tasks.filter((task) => task.version === version.number);
            if (!versionTasks.length || versionTasks.some((task) => task.stage !== 'done')) throw new Error('버전에 속한 작업을 모두 완료하세요.');
            if (version.snapshotId) throw new Error('파일로 저장한 버전입니다.');
            const gitOptions = { cwd: previous.cwd, timeout: 5000, windowsHide: true };
            const head = await gitVersion('git', ['rev-parse', 'HEAD'], gitOptions).then((r) => r.stdout.trim(), () => '');
            if (!head) throw new Error('버전을 확정할 Git 커밋을 찾을 수 없습니다.');
            if (draft.expectedHead && draft.expectedHead !== head) {
              send(res, 409, { error: '미리보기 이후 Git 커밋이 바뀌었습니다. 변경을 다시 확인하세요.' }); return true;
            }
            if (version.baseCommit && !await gitVersion('git', ['merge-base', '--is-ancestor', version.baseCommit, head], gitOptions).then(() => true, () => false)) {
              throw new Error('현재 Git 커밋이 버전 시작 커밋을 포함하지 않습니다.');
            }
            if (await versionDirty(previous, head) || head !== (await gitVersion('git', ['rev-parse', 'HEAD'], gitOptions)).stdout.trim()) {
              throw new Error('버전을 확정하기 전에 작업 폴더의 Git 변경을 커밋하세요.');
            }
            const versionResults = await captureVersionResults(previous, version.number, versionTasks);
            if (head !== (await gitVersion('git', ['rev-parse', 'HEAD'], gitOptions)).stdout.trim()) {
              send(res, 409, { error: '미리보기 이후 Git 커밋이 바뀌었습니다. 변경을 다시 확인하세요.' }); return true;
            }
            const project = projects.save({ ...previous, revision: draft.revision,
              versions: previous.versions.map((x) => x === version ? { ...x, completedCommit: head } : x) }, { versionResults });
            cleanupCompletedProjectTerminals(hub, project, { versionNumber: version.number });
            hub.overviewStale?.();
            send(res, 200, { project, autoStarted: [] });
            return true;
          }
          if (previous && Array.isArray(draft.versions)) {
            const before = new Map((previous.versions || []).map((version) => [version.number, version]));
            const head = draft.versions.some((version) => version && !before.has(version.number))
              ? await gitVersion('git', ['rev-parse', 'HEAD'], { cwd: previous.cwd, timeout: 5000, windowsHide: true }).then((r) => r.stdout.trim(), () => '')
              : '';
            draft.versions = [...before.values(), ...draft.versions
              .filter((version) => !version || !before.has(version.number))
              .map((version) => version && { number: version.number, goal: version.goal, createdAt: Date.now(), baseCommit: head, completedCommit: '' })];
          } else if (previous) draft.versions = previous.versions || [];
          else if (Array.isArray(draft.versions)) draft.versions = draft.versions.map((version) => version && { number: version.number, goal: version.goal });
          if (Array.isArray(draft.tasks)) draft.tasks = require('./project-board-input').boardTasks(draft.tasks, previous);
          const project = projects.save(draft);
          for (const run of project.fileRuns || []) {
            if (run.completingAt && !run.finishedAt && (!run.error || draft.tasks.some((task) => task.id === run.taskId && task.stage === 'done'))) {
              await hub.fileRuns.finish(project.id, run.id);
            }
          }
          ensureProjectDir(project.cwd);
          const planRuns = new Map();
          for (const task of project.tasks) {
            const record = pendingPlanRecords.get(task.id);
            if (!record || record.expires <= Date.now()) continue;
            if (!planRuns.has(record)) planRuns.set(record, { taskIds: [], version: task.version });
            planRuns.get(record).taskIds.push(task.id);
            pendingPlanRecords.delete(task.id);
          }
          for (const [record, { taskIds, version }] of planRuns) {
            if (record.sessionId) projects.remember([{ projectId: project.id, sessionId: record.sessionId, version, agent: record.agent,usageRole:'plan' }]);
            projects.recordVaultRun(project.id, taskIds, 'plan', record.agent, record.vault, record.at);
          }
          let autoStarted = [];
          if (project.autopilot) {
            const autoRes = await runProjectAutopilot(hub, project.id, { autoDispatch: true });
            autoStarted = autoRes.started || [];
          }
          const latest = projects.list().find((x) => x.id === project.id) || project;
          cleanupCompletedProjectTerminals(hub, latest);
          send(res, 200, { project: latest, autoStarted });
        } catch (e) { send(res, 400, { error: e.message }); }
        return true;
      }
      send(res, 405, { error: 'method not allowed' });
      return true;
    }

    if (p === '/api/projects/git' && req.method === 'GET') {
      const pid = url.searchParams.get('id') || '';
      const project = pid ? projects.list().find((x) => x.id === pid) : null;
      const cwd = url.searchParams.get('cwd') || project?.cwd || '';
      const file = url.searchParams.get('file') || '';
      const staged = url.searchParams.get('staged') === '1';
      const untracked = url.searchParams.get('untracked') === '1';
      const data = await inspectGit(cwd, { file, staged, untracked });
      send(res, 200, data);
      return true;
    }

    if (p.startsWith('/api/git/')) {
      const handler = require('./routes-git-review').createGitReviewRoutes({
        hub, projects, gitCheckpoints, inspectGit, send, body, authed,
        local: (r) => require('./schedule-api-input').localAccess(r),
      });
      if (await handler.handle(p, url, req, res)) return true;
    }

    if (p.startsWith('/api/code/')) {
      if (!authed(req, url)) { send(res, 401, { error: 'bad token' }); return true; }
      const resolveCwd = (pid, rawCwd, rawPath = '') => {
        const proj = pid ? projects.list().find((x) => x.id === pid) : null;
        if (rawCwd || proj?.cwd) return String(rawCwd || proj.cwd).trim();
        if (rawPath && path.isAbsolute(rawPath)) {
          // Match against known project roots or active terminal cwds
          const targetLower = path.resolve(rawPath).toLowerCase();
          const roots = [
            ...(projects.list?.() || []).map((x) => x.cwd),
            ...[...(hub.terms?.values?.() || [])].map((t) => t?.cwd),
          ].filter(Boolean).map((r) => path.resolve(r)).sort((a, b) => b.length - a.length);
          const hit = roots.find((r) => targetLower.startsWith(r.toLowerCase() + path.sep));
          if (hit) return hit;
          return path.dirname(path.resolve(rawPath));
        }
        return '';
      };
      const workspaceAllowed = cwd => local(req) || [...(projects.list?.() || []), ...(hub.terms?.values?.() || [])]
        .some(entry => entry.cwd && cwd && path.relative(entry.cwd, cwd) === '');
      try {
        if (p === '/api/code/search-settings' && ['GET', 'POST'].includes(req.method)) {
          if (!local(req)) { send(res, 403, { error: 'Local access required' }); return true; }
          if (req.method === 'GET' && url.searchParams.get('discover') === '1') {
            const desktop = await detectEverything();
            const candidate = desktop.running ? findEs() : '';
            send(res, 200, { ok: true, ...everything.settings(), desktop, candidate, canDownload: desktop.running === true && !candidate && esDownload.available });
            return true;
          }
          const input = req.method === 'POST' ? await body(req) : null;
          if (input?.action === 'download') {
            if (!(await detectEverything()).running) {
              send(res, 409, { ok: false, error: 'Everything must be running before downloading ES.' });
              return true;
            }
            const candidate = findEs() || await esDownload.fetch();
            send(res, 200, { ok: true, candidate });
            return true;
          }
          const settings = req.method === 'POST' ? await everything.save(input?.executable) : everything.settings();
          send(res, 200, { ok: true, ...settings });
          return true;
        }
        if (p === '/api/code/tree' && req.method === 'GET') {
          const cwd = resolveCwd(url.searchParams.get('id'), url.searchParams.get('cwd'));
          send(res, 200, codeWorkspace.listTree(cwd, url.searchParams.get('dir') || ''));
          return true;
        }
        if (p === '/api/code/find' && req.method === 'GET') {
          const cwd = resolveCwd(url.searchParams.get('id'), url.searchParams.get('cwd'));
          const controller = new AbortController();
          res.once('close', () => controller.abort());
          try {
            const match = await everything.find(cwd, url.searchParams.get('q') || '', controller.signal, workspaceAllowed(cwd));
            if (!controller.signal.aborted) send(res, 200, { ok: true, ...match });
          } catch (error) {
            if (!controller.signal.aborted) throw error;
          }
          return true;
        }
        if (p === '/api/code/history' && req.method === 'GET') {
          const cwd = resolveCwd(url.searchParams.get('id'), url.searchParams.get('cwd'));
          send(res, 200, codeOperations.history(cwd, url.searchParams.get('path'), url.searchParams.get('version')));
          return true;
        }
        if (p === '/api/code/operation' && req.method === 'POST') {
          const b = await body(req);
          send(res, 200, codeOperations.mutate(resolveCwd(b.id, b.cwd), b));
          return true;
        }
        if (p === '/api/code/preview' && ['GET', 'HEAD'].includes(req.method)) {
          const cwd = resolveCwd(url.searchParams.get('id'), url.searchParams.get('cwd'));
          if (!workspaceAllowed(cwd)) { send(res, 403, { error: 'Workspace access required' }); return true; }
          const root = codeWorkspace.normalizeRoot(cwd);
          const { rel, full } = codeWorkspace.assertInsideRoot(root, url.searchParams.get('path'));
          const stat = fs.statSync(full);
          if (!rel || !stat.isFile()) throw new Error('일반 파일만 열 수 있습니다.');
          if (url.searchParams.get('raw') === '1') { await serveArtifact(req, res, full); return true; }
          const ext = path.extname(full).slice(1).toLowerCase();
          let kind = artifactKind(full);
          if (kind === 'file') {
            try { codeWorkspace.readWorkspaceFile(root, rel); kind = 'text'; } catch {}
          }
          send(res, 200, { ok: true, kind, ext, name: path.basename(full), path: full, size: stat.size });
          return true;
        }
        if (p === '/api/code/file' && req.method === 'GET') {
          const filePath = url.searchParams.get('path') || '';
          const cwd = resolveCwd(url.searchParams.get('id'), url.searchParams.get('cwd'), filePath);
          if (url.searchParams.get('preview') === 'markdown' && !workspaceAllowed(cwd)) {
            send(res, 403, { error: 'Workspace access required' });
            return true;
          }
          send(res, 200, codeWorkspace.readWorkspaceFile(cwd, filePath));
          return true;
        }
        if (p === '/api/code/file' && req.method === 'POST') {
          const b = await body(req);
          const cwd = resolveCwd(b.id, b.cwd, b.path || '');
          const saved = await codeWorkspace.writeWorkspaceFile(cwd, b.path, b.content, {
            expectedHash: b.expectedHash || '',
            expectedMtimeMs: b.expectedMtimeMs,
            expectedMissing: b.expectedMissing === true,
            force: !!b.force,
            beforeWrite: async (item) => {
              codeOperations.backup(item.root, item.rel, item.full);
              await gitCheckpoints.createCheckpoint(cwd, {
                label: `편집 저장 전 백업 (${path.basename(b.path || '')})`,
                source: 'backup',
                dedupe: false,
              }).catch(() => {});
            },
          });
          send(res, 200, saved);
          return true;
        }
        if (p === '/api/code/search' && req.method === 'GET') {
          const cwd = resolveCwd(url.searchParams.get('id'), url.searchParams.get('cwd'));
          const q = url.searchParams.get('q') || '';
          const regex = url.searchParams.get('regex') === '1';
          const caseSensitive = url.searchParams.get('cs') === '1';
          const controller=new AbortController();
          const stop=()=>controller.abort();
          res.once?.('close',stop);
          try {
            const result=await codeWorkspace.searchWorkspaceCode(cwd,q,{regex,caseSensitive,signal:controller.signal});
            if(!controller.signal.aborted)send(res,200,result);
          } catch(error) {
            if(!controller.signal.aborted)throw error;
          } finally { res.off?.('close',stop); }
          return true;
        }
      } catch (e) {
        send(res, e?.conflict ? 409 : 400, { ok: false, conflict: !!e?.conflict, error: e.message || String(e),
          ...(p==='/api/code/file' && e?.conflict && {currentHash:e.currentHash,missing:e.missing}) });
        return true;
      }
    }

    return false;
  }

  return { deletingProjects, ensureProjectDir, eraseSingleRecord, handleProjectRoutes, projectAgents };
}

module.exports = { createProjectRoutes };
