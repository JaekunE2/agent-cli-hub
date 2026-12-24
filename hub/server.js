// Agent CLI Hub — Claude Code / Codex / Cursor agent sessions in one web page; local only (127.0.0.1), token-protected.
// English mode: reload this file with translated messages (i18n.js); Korean is the source language.
if (require('./i18n').takeOver(module)) return;
const I18N = require('./i18n');
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const os = require('os');
const CRASH_LOG = path.join(__dirname, 'server.log');
const errors = require('./hub-error-log')(CRASH_LOG);
setInterval(()=>errors.flush(),60000).unref();
const HEALTH_LOG = path.join(__dirname, 'hub-health.log');
const appendHealthLog = (line) => {
  try {
    if (fs.existsSync(HEALTH_LOG) && fs.statSync(HEALTH_LOG).size > 2 * 1024 * 1024) {
      const tail = fs.readFileSync(HEALTH_LOG, 'utf8').slice(-512 * 1024);
      fs.writeFileSync(HEALTH_LOG, tail, 'utf8');
    }
    fs.appendFileSync(HEALTH_LOG, `[${new Date().toISOString()}] ${line}\n`, 'utf8');
  } catch {}
};
let lastTcpSnapshotAt = 0;
const dumpTcpSnapshot = (reason) => {
  if (process.platform !== 'win32') return;
  const now = Date.now();
  if (now - lastTcpSnapshotAt < 60_000) return;
  lastTcpSnapshotAt = now;
  require('child_process').execFile('netstat', ['-ano', '-p', 'tcp'], { windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
    if (err || !stdout) { appendHealthLog(`[tcp-snapshot] reason=${reason} err=${err?.message || 'empty'}`); return; }
    const states = Object.create(null);
    const byPid = Object.create(null);
    for (const line of stdout.split(/\r?\n/)) {
      const p = line.trim().split(/\s+/);
      if (p.length >= 5 && p[0] === 'TCP') {
        states[p[3]] = (states[p[3]] || 0) + 1;
        const k = `${p[4]}:${p[3]}`;
        byPid[k] = (byPid[k] || 0) + 1;
      }
    }
    const top = Object.entries(byPid).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}=${v}`).join(' ');
    appendHealthLog(`[tcp-snapshot] reason=${reason} states=${JSON.stringify(states)} top=${top}`);
  });
};
let lastServerIncident = 0;
const logServerError = (tag, err) => {
  if (!errors.report(tag,err)) return;
  if (!tag.startsWith('schedule')) lastServerIncident = Date.now();
  if (err?.code === 'ENOBUFS' || err?.code === 'EADDRINUSE' || err?.code === 'EMFILE' || err?.code === 'ENFILE') {
    dumpTcpSnapshot(`${tag}:${err.code}`);
  }
  if (process.stderr.isTTY) console.error('['+tag+']',err?.code || err?.name || 'Error');
};
process.on('uncaughtException', (err) => logServerError('uncaughtException', err));
process.on('unhandledRejection', (err) => logServerError('unhandledRejection', err));
let stopSupervisor;
const logServerLifecycle = (tag, detail) => {
  if (tag === 'shutdown-request' || tag === 'signal') stopSupervisor?.();
  const msg = `[${new Date().toISOString()}] [${tag}] pid=${process.pid} ${detail}\n`;
  errors.write(msg.trimEnd());
};
process.on('exit', (code) => {
  errors.flush(true);
  const rssMB = Math.round(process.memoryUsage().rss / 1048576);
  logServerLifecycle('exit', `code=${code} uptime=${Math.round(process.uptime())}s rss=${rssMB}MB`);
});
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    logServerLifecycle('signal', sig);
    process.exit(0);
  });
}
try { os.setPriority(os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch {}
const crypto = require('crypto');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');
const { SearchIndex } = require('./searchindex');
const CA = require('./codex-accounts');
const codexTokenLedger = require('./codex-token-ledger');
const codexRecoveryArgs = require('./terminal-recovery');
const { PTY_KEYS } = require('./immediate-send');
const { readSession: readAgySession, agyStatusFromScreen, stripAnsi } = require('./agy-session');
const projects = require('./projects')();
const { efforts, MODEL_RE } = require('./project-validation');
const { fingerprint, projectSession, sessionId: validSessionId } = require('./project-history');
const { createAccountPrefsStore, buildRecoveryLaunchArgs } = require('./account-prefs');
const { createProjectHarnessStore } = require('./project-harness');
const { createProjectRefsStore } = require('./project-refs');
const { checkAutopilotCompletions } = require('./project-autopilot');
const { generatePlan, generateSubtasks, cliModelEffortArgs, inspectWorkspace, resolveCliExecutable, enrichedCliEnv } = require('./project-plan');
const { scanFloorplan } = require('./workspace-floorplan');
const { runTaskSubChatTurn } = require('./task-subchat');
const { deleteCliRecord, uuid: recordUuid } = require('./delete-cli-record');
const { ownedRoots, verifiedRoot, probeRoot, stopTerminal } = require('./project-stop');
const { pickDirectory } = require('./win-folder-picker');
const { forkClaudeJsonlAt, forkCodexJsonlAt, inferCodexHomeFromFile, editClaudeJsonlAt, editCodexJsonlAt, writeBranchContextFile, createBranchStore } = require('./conversation-branches');
const { createUnifiedVault } = require('./unified-vault');
const { createTermManager, waitForTerminalInput, dispatchTerminalPrompt } = require('./term-manager');
const { prepareProjectPrompt } = require('./project-prompt');
const { useTermScreen, trimIdleTermScreens } = require('./term-screen-cache');
const { createTermEventStore } = require('./term-events');
const { createAccountSwitchService } = require('./account-switch');
const { createProjectRoutes } = require('./routes-projects');
const { createSessionRoutes, autoConfirmBranchStartupPrompts } = require('./routes-sessions');
const { createHookTransport } = require('./session-hook-transport');
const { createSystemRoutes } = require('./routes-system');
const { createWorkspaceContexts } = require('./workspace-contexts');
const { createWorkspaceExecution, nativeFolderKey } = require('./workspace-execution');
const { WorkspaceError } = require('./workspace-paths');
const { createWorkspaceFolderRoutes, workspaceFailure } = require('./routes-workspace-folders');
const { createScheduleEngine } = require('./schedules');
const { createWorkerRunner } = require('./schedule-worker');
const { createScheduleTermRunner, findScheduleTerm } = require('./schedule-term-runner');
const { createScheduleRoutes } = require('./routes-schedules');
const { createScheduleTransport } = require('./schedule-transport');
const { error: scheduleError } = require('./schedule-fields');
const INSTANCE = require('./instance');
const { createServerHost: createPluginHost } = require('./plugins');

const cleanModelEffort = (model, effort) => {
  const m = String(model || '').trim();
  const ef = String(effort || '').trim();
  return { model: m && MODEL_RE.test(m) ? m : '', effort: ef && efforts.includes(ef) ? ef : '' };
};

const DEFAULT_PORT = 7777;
const PORT = Number(process.env.CCD_PORT || DEFAULT_PORT);
const HOST = '127.0.0.1';
const SERVER_BUILD_ID = String(Date.now());
const recovery = require('./hub-recovery')({root:__dirname, port:PORT, build:SERVER_BUILD_ID,
  from:process.env.CCD_RECOVERY_FROM, log:appendHealthLog});
delete process.env.CCD_RECOVERY_FROM;
const CLAUDE_DIR = path.join(os.homedir(), '.claude');
const BRANCH_STORE_FILE = path.join(__dirname, '.branches.json');
const BRANCH_BACKUP_DIR = path.join(__dirname, '.session-backups');
const CONFIG_FILE = path.join(__dirname, 'config.json');
let configCache = { sig: '', data: null };
function readHubConfig() {
  try {
    const st = fs.statSync(CONFIG_FILE);
    const sig = `${st.size}:${Math.trunc(st.mtimeMs)}`;
    if (configCache.data && configCache.sig === sig) return configCache.data;
    const data = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    configCache = { sig, data };
    return data;
  } catch (err) {
    logServerError('config-read', err);
    return configCache.data || {};
  }
}
const CONFIG = readHubConfig();
const PY = process.env.CCD_PYTHON || CONFIG.python || 'python';
const TOKEN_FILE = path.join(__dirname, '.token');
if (!fs.existsSync(TOKEN_FILE)) fs.writeFileSync(TOKEN_FILE, crypto.randomBytes(18).toString('hex'));
const TOKEN = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
const COOKIE_TOKEN = crypto.createHmac('sha256', TOKEN).update('hub-session-cookie').digest('hex');
const HOOK_TOKEN = crypto.createHmac('sha256', TOKEN).update('subagent-hooks').digest('hex');

const accountPrefs = createAccountPrefsStore({ cleanModelEffort });
const projectHarness = createProjectHarnessStore();
const projectRefs = createProjectRefsStore(path.join(__dirname, 'data', 'project-refs'));
const conversationBranches = createBranchStore(BRANCH_STORE_FILE);
const termEvents = createTermEventStore(path.join(__dirname, 'data', 'term-events.json'));
// Antigravity (agy) support stays in the code but is off unless config "antigravity": true
const AGY_ON = CONFIG.antigravity === true;
const index = new SearchIndex(path.join(CLAUDE_DIR, 'projects'), undefined, AGY_ON ? undefined : []);
const sessionDisplayTitle = (id, doc) => conversationBranches.getTitle(id) || conversationBranches.baseTitle(id, doc?.title) || null;
const unifiedVault = createUnifiedVault({
  detectCli:detectScheduleCli,
  repoRoot: path.resolve(__dirname, '..'),
  vaultDir: CONFIG.vaultDir ? path.resolve(__dirname, CONFIG.vaultDir) : '',
  configPath: CONFIG_FILE,
});

// ---------- console helper (python, JSON lines) ----------
let helper, helperBuf = '', rid = 0, helperFails = 0, helperMissing = null;
const pending = new Map();
function startHelper(python = PY) {
  helper = spawn(python, [path.join(__dirname, 'consolehelper.py')], { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } });
  helper.stdout.setEncoding('utf8');
  helper.stdout.on('data', (d) => {
    helperBuf += d;
    let i;
    while ((i = helperBuf.indexOf('\n')) >= 0) {
      const line = helperBuf.slice(0, i); helperBuf = helperBuf.slice(i + 1);
      try { const r = JSON.parse(line); pending.get(r.rid)?.(r); pending.delete(r.rid); } catch {}
    }
  });
  helper.stderr.on('data', (d) => console.error('[helper]', String(d).trim()));
  const started = Date.now();
  helper.on('error', (e) => {
    if (e.code !== 'ENOENT') return;
    for (const cb of pending.values()) cb({ok:false, error:'helper unavailable'});
    pending.clear();
    if (python === 'python' && !process.env.CCD_PYTHON && !CONFIG.python &&
        process.platform === 'win32' && process.env.LOCALAPPDATA) {
      const dir = path.join(process.env.LOCALAPPDATA, 'Programs', 'Python');
      let versions = [];
      try { versions = fs.readdirSync(dir, { withFileTypes: true }); } catch {}
      const fallback = versions.filter(v => v.isDirectory() && /^Python3[0-9]+$/.test(v.name))
        .sort((a,b) => Number(b.name.slice(6)) - Number(a.name.slice(6)))
        .map(v => path.join(dir, v.name, 'python.exe')).find(p => fs.existsSync(p));
      if (fallback) return startHelper(fallback);
    }
    helperMissing = 'Python을 찾을 수 없습니다. config.json의 python 경로를 확인하세요.';
  });
  helper.on('exit', () => {
    for (const cb of pending.values()) cb({ ok: false, error: helperMissing || 'helper exited' });
    pending.clear();
    helperFails = Date.now() - started < 5000 ? helperFails + 1 : 0;
    if (helperMissing || helperFails > 5) { helperMissing = helperMissing || 'console helper keeps crashing; console-window features disabled'; console.error('[helper]', helperMissing); return; }
    setTimeout(startHelper, 1000, python);
  });
}
startHelper();

let chain = Promise.resolve(), listCache = null, listAt = 0, listInflight = null;
function helperCallRaw(req) {
  if (helperMissing) return Promise.resolve({ ok: false, error: helperMissing, consoles: [] });
  const run = () => new Promise((resolve) => {
    if (!helper?.stdin?.writable) return resolve({ ok: false, error: 'helper not ready' });
    const id = ++rid;
    const t = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 8000);
    pending.set(id, (r) => { clearTimeout(t); resolve(r); });
    try { helper.stdin.write(JSON.stringify({ ...req, rid: id }) + '\n'); }
    catch { clearTimeout(t); pending.delete(id); resolve({ ok: false, error: 'helper write failed' }); }
  });
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}
function helperCall(req) {
  if (CONFIG.consoles === false) return Promise.resolve(req.op === 'list' ? { ok: true, consoles: [] } : { ok: false, error: 'console windows are turned off (config consoles: false)' });
  if (req.op === 'list' && !req.fresh && !helperMissing) {
    if (listCache && Date.now() - listAt < 2000) return Promise.resolve(listCache);
    if (!listInflight) listInflight = helperCallRaw({ op: 'list' }).then((r) => { if (r && r.ok !== false) { listCache = r; listAt = Date.now(); } listInflight = null; return r; });
    if (listCache && Date.now() - listAt < 60000) return Promise.resolve(listCache);
    return listInflight.then((r) => (r && r.ok !== false) || !listCache ? r : listCache);
  }
  return helperCallRaw(req.op === 'list' ? { op: 'list' } : req);
}

let lastIndexAt = 0;
const refreshIndex = () => index.refresh().then((r) => { lastIndexAt = Date.now(); return r; });
const connectIndexWatches = index.watchFiles(sessionId => {
  hub.publishEvent?.('transcript', { sessionId });
  hub.projectEvents?.transcript?.(sessionId);
});
connectIndexWatches();
const indexError = error => logServerError('search-index', error);
refreshIndex().then(() => console.log('search index ready:', index.docs.size, 'sessions')).catch(indexError);
setInterval(() => {
  connectIndexWatches();
  refreshIndex().catch(indexError);
}, 120_000).unref?.();
const watchAutopilot = () => checkAutopilotCompletions(hub).catch((e) => console.error('[autopilot-watch]', e));

const { createRemoteCliManager } = require('./remote-cli');
const { createCHBookManager } = require('./chbook');
const chbookManager = createCHBookManager({ dir: __dirname });
chbookManager.ensureIssued().catch(() => {});
const { createDotsManager } = require('./dots');
const { createDotsBridge } = require('./dots-bridge');
const dotsManager = createDotsManager({ dir: __dirname });
const dotsBridge = createDotsBridge({ hubDir: __dirname, hubPort: PORT, getToken: () => TOKEN, port: CONFIG.dotsPort });
let consoleTitleCache = new Map();
const hub = {
  logServerLifecycle,
  recovery, lastError:errors.latest,
  getVaultDir: () => unifiedVault.getVaultDir(),
  remoteCli: createRemoteCliManager({ dir: __dirname, config: CONFIG, getVaultDir: () => unifiedVault.getVaultDir() }),
  chbook: chbookManager,
  dots: dotsManager,
  dotsBridge,
  baseDir: __dirname, port: PORT, token: TOKEN, hookToken: HOOK_TOKEN, config: CONFIG, instance: INSTANCE, agyEnabled: AGY_ON, buildId: SERVER_BUILD_ID, claudeDir: CLAUDE_DIR, I18N,
  index, projects, accountPrefs, projectHarness, projectRefs, unifiedVault, conversationBranches, termEvents, sessionDisplayTitle, branchBackupDir: BRANCH_BACKUP_DIR,
  CA, codexRecoveryArgs, cliModelEffortArgs, buildRecoveryLaunchArgs, cleanModelEffort,
  fingerprint, projectSession, validSessionId, generatePlan, generateSubtasks, inspectWorkspace, scanFloorplan,
  runTaskSubChatTurn, deleteCliRecord, recordUuid, ownedRoots, verifiedRoot, probeRoot, stopTerminal, pickDirectory,
  forkClaudeJsonlAt, forkCodexJsonlAt, inferCodexHomeFromFile, editClaudeJsonlAt, editCodexJsonlAt, writeBranchContextFile,
  PTY_KEYS, agyStatusFromScreen, readAgySession, stripAnsi,
  helperCall, refreshIndex, getLastIndexAt: () => lastIndexAt, getHelperMissing: () => helperMissing,
  setConsoleTitleCache: (m) => { consoleTitleCache = m; },
};

hub.projectRecord = (t) => {
  const agent = hub.agentOf(t);
  if (agent === 'codex' && t.matchedProjectSession) return t.matchedProjectSession;
  const sid = projectSession(t, agent, index.docs.values(), agent === 'agy' ? hub.agySessionOf(t) : null);
  if (agent === 'codex') return t.matchedProjectSession ||= sid;
  return sid;
};
hub.projectTermRecord = (t) => {
  if (!t.meta.projectTask) return;
  const sid = hub.projectRecord(t);
  const attempt = { termId: String(t.id), startedAt: t.startedAt || t.meta.spawnedAt, model: t.meta.model,
    exitCode: t.exited, endedAt: t.exitedAt, failedLaunch: t._failedLaunch || undefined };
  return { projectId: t.meta.projectTask.projectId, taskId: t.meta.projectTask.taskId, sessionId: sid,
    agent: hub.agentOf(t), accountId: t.account?.id, tokens: sid ? index.get(sid)?.tokens : null, attempt };
};
hub.rememberProjectTerm = t => {
  const pair = hub.projectTermRecord(t);
  if (pair) projects.remember([pair]);
};

Object.assign(hub, createTermManager(hub));
setInterval(() => trimIdleTermScreens(hub.terms.values()), 30_000).unref();
hub.plugins = createPluginHost(hub);
Object.assign(hub, createAccountSwitchService(hub));
hub.chatProgress = require('./chat-progress').createChatProgress(hub);
const chatProgressRoutes = require('./chat-progress-routes')(hub.chatProgress);
index.onChatProgress = hub.chatProgress.change;
hub.geminiChat = require('./gemini-chat').createGeminiChat(hub);
const geminiChatRoutes = require('./gemini-chat-routes')(hub, hub.geminiChat);
hub.structuredChat = require('./structured-chat').createStructuredChat(hub);
const structuredChatRoutes = require('./structured-chat-routes')(hub.structuredChat, hub);
const sandboxRoutes = require('./sandbox-routes')(hub);
const androidTestRoutes = require('./android-test-routes')();
const previewRoutes = require('./preview-routes')(hub);

function describePid(pid) {
  if (!pid) return {};
  const s = hub.liveSessions().find((x) => x.pid === pid);
  if (!s) return { pid };
  const t = [...hub.terms.values()].find((x) => x.pid && x.exited === null && x.liveTitle && x.pid === pid);
  const d = index.get(s.sessionId);
  const first = d?.firstPrompt ? d.firstPrompt.split('\n')[0].slice(0, 60) : null;
  return { pid, session: s.sessionId, title: (t && t.liveTitle.replace(/^[^\p{L}\p{N}]+\s*/u, '')) || d?.title || first || s.name, cwd: s.cwd };
}

async function procTable() {
  const r = await helperCall({ op: 'procs' });
  return (r.ok && r.procs) ? new Map(r.procs.map(([pid, name, ppid]) => [pid, { name, ppid }])) : null;
}

const artifactsMod = require('./artifacts')({ dir: __dirname, index, terms: hub.terms, termSessionId: hub.termSessionId, loadStructuredChat: hub.structuredChat.load });
const notifier = require('./notify')(CONFIG);
const watchdogOn = INSTANCE.watchdog;
if (INSTANCE.main) {
  hub.chbookActivity = require('./chbook-activity')(hub);
  hub.chbookMonitor = require('./chbook-monitor')(hub, hub.chbookActivity);
}

function makeGpuQ() {
  const config = readHubConfig();
  return require('./gpu')({
    dir: __dirname, file: PORT === 7777 ? 'gpu-queue.json' : `gpu-queue-${PORT}.json`, config, pidAlive: hub.pidAlive, describePid, readOnly: !INSTANCE.gpuGrant,
    describeTerm(id) {
      const t = hub.terms.get(id);
      if (!t || t.exited !== null) return null;
      return { term: id, pid: t.pid || null, session: hub.termSessionId(t) || null, title: t.liveTitle || t.title, cwd: t.cwd };
    },
    procTable: async () => {
      const t = await procTable();
      if (t) {
        const cons = (await helperCall({ op: 'list' })).consoles || [];
        consoleTitleCache = new Map(cons.filter((c) => c.visible && !/^[A-Za-z]:[\\/]/.test(c.title)).flatMap((c) => c.pids.map((p) => [p, c.title])));
      }
      return t;
    },
    consoleTitleOf: (pids) => { for (const p of pids) if (consoleTitleCache.has(p)) return consoleTitleCache.get(p).replace(/^[^\p{L}\p{N}]+\s*/u, ''); return null; },
  });
}
function makeResearch() {
  try {
    return require('./research')({
      terms: hub.terms, createTerm: hub.createTerm, termSessionId: hub.termSessionId, liveSessions: () => hub.liveSessions(), helperCall, index, aiUsage: hub.aiUsage,
      sleep: hub.sleep, SUBMIT_DELAY: hub.SUBMIT_DELAY, termInfo: hub.termInfo, tokenAccounts: hub.tokenAccounts,
      notify: notifier.send, switchCandidates: hub.switchCandidates,
      async dispatchPrompt(t, text) {
        await waitForTerminalInput(hub, t);
        await dispatchTerminalPrompt(hub, t, text, { cli: 'claude', repeatSubmit: false });
      },
      publicUrl: () => { try { return remoteInfo().urls[0]; } catch { return null; } },
    });
  } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') console.error('[research]', e.message); return null; }
}
function makeCalendar() {
  const config = readHubConfig();
  return require('./calendar')({ config, port: PORT, readOnly: !INSTANCE.calendarWrite, sources: () => hub.plugins.collect('calendarSources').flat() });
}
function makeDrive() {
  const config = readHubConfig();
  return require('./gdrive').createDriveSync({ baseDir: __dirname, port: PORT, config });
}
function makeApps() {
  return require('./apps')({
    // update checks of installed store apps (and auto updates) only on the main hub
    updateChecks: Boolean(INSTANCE.main && watchdogOn),
    onAppRun: hub.chbookMonitor?.app,
    terms: hub.terms,
    createTerm: hub.createTerm,
    codexLaunch: hub.codexLaunch,
    agyExe: hub.agyExe,
    termSessionId: hub.termSessionId,
    sessionInfo: id => index.get(id),
    planTerminalWorkspace(cli, cwd, resume) {
      const key = nativeFolderKey(cli, resume);
      const execution = hub.workspaceExecution;
      return execution?.plan({ source: execution.native(key), cwd, resumeKey: key });
    },
    liveSessions: () => hub.liveSessions(),
    async sendTerminalPrompt(term, text) {
      const cli = hub.agentOf(term);
      if (!cli) throw new Error('연결된 터미널에 CLI 세션이 없습니다.');
      const prompt = cli === 'codex' ? prepareProjectPrompt(__dirname, text, term.meta?.cmd, true) : text;
      await waitForTerminalInput(hub, term);
      if (term._queuedChatSubmitting || term._projectDispatchPending || term.meta?.queuedChat?.length) {
        throw new Error('연결된 터미널에 먼저 처리할 입력이 있습니다.');
      }
      hub.touchUserInput(term);
      await dispatchTerminalPrompt(hub, term, prompt, { cli, repeatSubmit: false });
    },
    artifactsMod,
    termInfo: hub.termInfo,
    listCliAccounts: agent => hub.projectAccounts.list(agent),
    async runLocalAction({ cwd, serverId, model, prompt, signal }) {
      const { localDirectTarget, runLocalDirect } = require('./structured-local-direct');
      const target = await localDirectTarget(hub, serverId, model, 'auto');
      return runLocalDirect(hub, target, cwd, prompt, signal, () => {}, true);
    },
    async resolveCliAccount(agent, id) {
      if (agent === 'agy' && id.startsWith('agyswap:')) await hub.agySwap.refresh({ force: false });
      const auth = hub.projectAccounts.resolve(agent, id);
      if (agent === 'codex') return { CODEX_HOME: path.join(os.homedir(), '.codex'), ...auth.env };
      if (auth.switchAgySwap) {
        const active = hub.agySwap.getFast().accounts.find(account => account.active);
        if (active?.id !== id) await hub.ensureAgySwap(auth);
        return { GEMINI_API_KEY: '', GOOGLE_API_KEY: '', HUB_APP_AGY_PROVIDER: 'antigravity' };
      }
      return { ...auth.env, HUB_APP_AGY_PROVIDER: 'gemini' };
    },
  });
}

let gpuQ = makeGpuQ();
let research = makeResearch();
let calendarMod = makeCalendar();
let driveMod = makeDrive();
let appsMod = makeApps();
const hubUpdater = require('./hub-update').createHubUpdater({
  baseDir: __dirname,
  repoRoot: path.resolve(__dirname, '..'),
  updateChecks: Boolean(INSTANCE.main && watchdogOn),
  getTerms: () => hub.terms,
  getGpuQ: () => gpuQ,
  getPtyHostPid: () => hub.getPtyHostPid(),
  procTable,
});
hub.dotsRecovery = require('./dots-recovery')(hub);
const projectRoutes = createProjectRoutes(hub);
const hookTransport = createHookTransport(hub);
hub.toolHooks = hookTransport.toolHooks;
hub.artifacts = artifactsMod;
hub.verificationRuns = require('./verification-runs').createVerificationRuns(path.join(__dirname, 'data', 'verification-runs.json'));
const workspaceContexts = createWorkspaceContexts(path.join(__dirname, 'data', 'workspace-contexts.json'));
const sessionRoutes = createSessionRoutes(hub, workspaceContexts, logServerError);
hub.confirmTerminalStartup = (term, options) => autoConfirmBranchStartupPrompts(hub, term, 18000, options);
if (INSTANCE.autopilot) {
  hub.forgeWatch=require('./forge-watch')(hub);
  try { hub.projectCiWatch = require('./project-ci-watch').createCiWatch(hub, path.join(__dirname, 'data', 'project-ci-watch.json')); }
  catch (error) { logServerError('project-ci-watch-load', error); }
}
setInterval(sessionRoutes.drainQueuedChat, 250).unref();
hub.workspaceExecution = createWorkspaceExecution(workspaceContexts, sessionRoutes.folderSession);
hub.verifyProjectBehavior = require('./project-verification').createProjectVerification(hub.verificationRuns,
  cwd => hub.workspaceExecution.plan({ folders: { primaryCwd: cwd, referenceDirs: [] }, cwd }));
hub.projectCandidates = require('./project-candidates').createProjectCandidates(hub, createScheduleTermRunner({
  getBaseUrl: () => `http://${HOST}:${PORT}`, getToken: () => TOKEN, hub,
}));
const workspaceFolderRoutes = createWorkspaceFolderRoutes(workspaceContexts, sessionRoutes.folderSession, logServerError);
let scheduleEngine;
hub.findScheduleRun = id => scheduleEngine?.snapshot().runs.find(run => run.id === id);
hub.hasTerminalSchedule = (term, sid) => {
  const data = scheduleEngine?.snapshot();
  if (!data) return false;
  const matches = target => target && (target.sessionId === sid ||
    (String(target.termId) === term.id && (!target.termStartedAt || target.termStartedAt === term.startedAt)));
  return data.schedules.some(item => item.state === 'active' && matches(item.target))
    || data.runs.some(run => ['queued', 'starting', 'running'].includes(run.status)
      && (matches(run.targetSnapshot) || data.schedules.some(item => item.id === run.scheduleId && matches(item.target))));
};
hub.scheduleAttention = () => {
  const data = scheduleEngine?.snapshot();
  if (!data) return [];
  return require('./schedule-attention')(data);
};
function detectScheduleCli(cliId) {
  const raw = cliId === 'codex'
    ? (hub.codexExe?.() || 'codex.exe')
    : cliId === 'agy'
      ? (hub.agyExe?.() || 'agy.exe')
      : 'claude.exe';
  const resolved = resolveCliExecutable(raw);
  if (resolved && path.isAbsolute(resolved) && fs.existsSync(resolved)) return resolved;
  const dirs = String(enrichedCliEnv().PATH || process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const names = process.platform === 'win32'
    ? (/\.(exe|cmd|bat)$/i.test(resolved) ? [resolved] : [`${resolved}.exe`, `${resolved}.cmd`, `${resolved}.bat`, resolved])
    : [resolved];
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      try { if (fs.statSync(candidate).isFile()) return candidate; } catch {}
    }
  }
  return null;
}
function buildScheduleCapabilities() {
  const specs = [
    { id: 'codex', label: 'Codex', referenceMode: 'context' },
    { id: 'claude', label: 'Claude', referenceMode: 'add-dir' },
    { id: 'agy', label: 'Antigravity', referenceMode: 'context' },
  ];
  return {
    activateOnSave: true,
    get cli() {
      const clis = specs.map(s => {
      const cmd = s.id === 'agy' && !AGY_ON ? null : detectScheduleCli(s.id);
      return {
        id: s.id, label: s.label, accountIds: ['default'], referenceMode: s.referenceMode,
        get accounts() {
          const active = s.id === 'agy' ? hub.agySwap.getFast().accounts?.find(a => a.active)?.id : '';
          return hub.projectAccounts.list(s.id).filter(a => !a.id.startsWith('agyswap:') || a.id === active);
        },
        available: Boolean(cmd), reason: cmd ? null : 'RUNNER_UNAVAILABLE',
        };
      });
      const servers = require('./local-llm-servers').localServers(hub).list().filter(server => server.models?.length);
      if (servers.length) clis.push({ id: 'local', label: '로컬 LLM', available: true,
        accountIds: servers.map(server => server.id),
        accounts: servers.map(({ id, label, models }) => ({ id, label, models })) });
      return clis;
    },
  };
}
const scheduleCapabilities = buildScheduleCapabilities();
Object.defineProperty(scheduleCapabilities, 'apps', { enumerable: true, get: () => appsMod.scheduleApps() });
const scheduleRoutes = createScheduleRoutes(() => scheduleEngine, scheduleCapabilities, logServerError, runs => appsMod.scheduleOutputs(runs));
const scheduleTransport = createScheduleTransport(() => scheduleEngine, logServerError);

function resolveScheduleTarget({ appId, actionId, projectId, version, taskId, cwd, sessionId = '', termId = '', termStartedAt = 0, cli = 'codex', accountId = 'default', referenceDirs = [], model, effort }) {
  if (appId) return appsMod.scheduleAction({ appId, actionId });
  const {project,taskText,validRefs}=require('./schedule-context').scheduleContext({projectId,version,taskId,referenceDirs},projects);
  const structured = hub.structuredChat.load(sessionId);
  const gemini = hub.geminiChat.load(sessionId);
  const chat = structured || gemini;
  if (chat) {
    if (gemini?.cli || !fs.statSync(chat.cwd, { throwIfNoEntry: false })?.isDirectory()) {
      throw scheduleError('TARGET_MISSING', '대화의 실행 경로나 작업 폴더를 확인하세요.');
    }
    return { sessionId, cwd: chat.cwd, cli: structured?.agent || 'gemini', accountId: chat.account, structured: true,
      taskText, referenceDirs: validRefs };
  }
  if (cli === 'local' && !sessionId && !termId) {
    const selected = require('./local-llm-servers').localServers(hub).get(accountId);
    const targetCwd = project?.cwd || cwd;
    if (!selected?.models.includes(model)) throw scheduleError('ACCOUNT_UNAVAILABLE', '로컬 LLM 서버와 모델을 선택하세요.');
    if (!targetCwd || !fs.statSync(targetCwd, { throwIfNoEntry: false })?.isDirectory()) {
      throw scheduleError('TARGET_MISSING', '작업 폴더를 확인하세요.');
    }
    return { cwd: path.resolve(targetCwd), cli, accountId, model, effort: 'auto', structured: true, taskText, referenceDirs: validRefs };
  }
  let workCwd = project?.cwd || '';
  const liveTerm = findScheduleTerm(hub, { termId, sessionId, termStartedAt });
  const effectiveSessionId = String(sessionId || (liveTerm ? hub.termSessionId?.(liveTerm) : '') || '').trim();
  const sessionDoc = effectiveSessionId ? index.get(effectiveSessionId) : null;
  if (liveTerm) {
    if (liveTerm.meta?.remoteRun) throw scheduleError('CAPABILITY_UNSUPPORTED', '원격 CLI 스케줄은 원격 실행 결과 수집 설정이 필요합니다.');
    const info = hub.termInfo(liveTerm);
    cli = info.agent;
    accountId = info.account?.id || 'default';
  } else {
    if ((termId || sessionId) && !sessionDoc) throw scheduleError('TARGET_MISSING', '이어갈 기존 세션을 찾을 수 없습니다.');
    cli = sessionDoc?.agent || cli;
    if (sessionDoc && cli === 'agy' && !require('./agy-session').hasAgyCliConversation(effectiveSessionId)) {
      throw scheduleError('TARGET_MISSING', '이어갈 Antigravity 대화를 찾을 수 없습니다.');
    }
    if (sessionDoc?.file && cli === 'codex' && accountId === 'default') {
      const home = inferCodexHomeFromFile(sessionDoc.file);
      const original = home && CA.accounts(hub.USAGE_DIR).find(a => a.home && path.relative(a.home, home) === '');
      if (original) accountId = original.id;
    }
    if (cli === 'agy' && accountId.startsWith('agyswap:') &&
        !hub.agySwap.getFast().accounts?.some(a => a.id === accountId && a.active)) {
      throw scheduleError('ACCOUNT_UNAVAILABLE', 'Antigravity의 현재 로그인 계정이 스케줄 계정과 다릅니다.');
    }
  }

  if (!projectId) {
    const candidateCwd = cwd || liveTerm?.cwd || sessionDoc?.cwd || '';
    try {
      if (!candidateCwd || !fs.statSync(candidateCwd).isDirectory()) throw new Error('not dir');
      workCwd = candidateCwd;
    } catch {
      throw scheduleError('TARGET_MISSING', 'Schedule working folder not found');
    }
  }
  if (!['codex', 'claude', 'agy'].includes(cli) || (cli === 'agy' && !AGY_ON)) {
    throw scheduleError('CAPABILITY_UNSUPPORTED', '선택한 CLI에서 스케줄을 실행할 수 없습니다.');
  }
  const cmd = detectScheduleCli(cli) || liveTerm?.meta?.cmd;
  if (!cmd) throw scheduleError('CAPABILITY_UNSUPPORTED', `Schedule CLI (${cli}) is unavailable`);
  const env = enrichedCliEnv();
  for (const k of Object.keys(env)) {
    if (/^(CLAUDECODE|CLAUDE_PID|CLAUDE_CODE_)/i.test(k)) delete env[k];
  }
  if (!liveTerm && accountId !== 'default') {
    try { Object.assign(env, hub.projectAccounts.resolve(cli, accountId).env); }
    catch (cause) { throw scheduleError('ACCOUNT_UNAVAILABLE', cause.message); }
  }
  let args;
  if (cli === 'claude') {
    args = [
      ...(effectiveSessionId ? ['--resume', effectiveSessionId] : []),
      '--print', '--permission-mode', 'plan', '--output-format', 'json',
      ...validRefs.flatMap(d => ['--add-dir', d]),
    ];
  } else if (cli === 'agy') {
    args = [
      ...(effectiveSessionId ? ['--conversation', effectiveSessionId] : []),
      '--print', '--output-format', 'json',
    ];
  } else {
    args = effectiveSessionId
      ? ['exec', 'resume', '--json', '--skip-git-repo-check', effectiveSessionId, '-']
      : ['exec', '--json', '--skip-git-repo-check', '--sandbox', 'read-only', '-'];
  }
  return {
    cli, cwd: workCwd, cmd, args, env, taskText, referenceDirs: validRefs,
    sessionId: effectiveSessionId, termId: liveTerm ? String(liveTerm.id) : '', accountId, model, effort,
    termStartedAt: liveTerm ? (liveTerm.startedAt || liveTerm.meta?.spawnedAt || 0) : 0,
  };
}
Object.assign(hub, {
  ...projectRoutes,
  ...sessionRoutes,
  searchIndex: index,
  localBaseUrl: () => `http://${HOST}:${PORT}`,
  localToken: () => TOKEN,
  readCodexTokens: codexTokenLedger.readTokens,
  procTable, artifactsMod, gpuQ: () => gpuQ, research: () => research, calendarMod: () => calendarMod, driveMod: () => driveMod, appsMod: () => appsMod, hubUpdater,
});
const systemRoutes = createSystemRoutes(hub);

gpuQ.start();
if (research && watchdogOn) research.start();
if (watchdogOn) {
  calendarMod.start();
  hub.ensureTrayMonitor();
  const tokenLedgerError = err => logServerError('codex-token-ledger', err);
  codexTokenLedger.watchCodexTokens({
    usageDir: hub.USAGE_DIR, getUsage: () => hub.aiUsage(true), onError: tokenLedgerError,
  }).catch(tokenLedgerError);
  if (AGY_ON) setTimeout(() => { if (hub.agyQuota.ageMs() >= 180_000) hub.agyQuota.refresh({ force: true }).catch(() => {}); }, 3000).unref();
  if (AGY_ON) setInterval(() => { if (hub.agyQuota.ageMs() >= 4 * 60_000) hub.agyQuota.refresh({ force: true }).catch(() => {}); }, 5 * 60_000).unref();
  const sweepOrphanMcps = () => {
    for (const t of hub.terms.values()) {
      if (t.exited !== null && typeof t.buf === 'string' && t.buf.length > 16384) t.buf = t.buf.slice(-16384);
    }
    if (process.platform !== 'win32') return;
    const ps = [
      '$all = [System.Collections.Generic.HashSet[int]]::new([int[]](Get-Process).Id);',
      '$procs = Get-CimInstance Win32_Process -Filter "Name=\'node.exe\' OR Name=\'cmd.exe\'";',
      '$byId = @{}; foreach ($p in $procs) { $byId[[int]$p.ProcessId] = $p };',
      'foreach ($p in $procs) {',
      '  if ($p.Name -ne \'node.exe\') { continue }',
      '  if ($p.CommandLine -notmatch \'chrome-devtools-mcp|server-sequential-thinking|gemini-notebook\\\\mcp-server\\.js\') { continue }',
      '  $chain = @([int]$p.ProcessId); $cur = [int]$p.ParentProcessId; $rootDead = $false;',
      '  for ($d = 0; $d -lt 6; $d++) {',
      '    if (-not $all.Contains($cur)) { $rootDead = $true; break }',
      '    $anc = $byId[$cur];',
      '    if ($anc -and ($anc.Name -eq \'cmd.exe\' -or ($anc.Name -eq \'node.exe\' -and $anc.CommandLine -match \'npx-cli\\.js\'))) { $chain += $cur; $cur = [int]$anc.ParentProcessId; continue }',
      '    break',
      '  }',
      '  if ($rootDead) { foreach ($id in $chain) { try { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue } catch {} } }',
      '}',
    ].join(' ');
    require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 15000 }, () => {});
  };
  setTimeout(sweepOrphanMcps, 20_000).unref?.();
  setInterval(sweepOrphanMcps, 10 * 60_000).unref?.();
}

function reloadModules(which) {
  const done = [];
  const fresh = (rel) => { delete require.cache[require.resolve(rel)]; };
  if (which.includes('gpu')) { fresh('./gpu'); const next = makeGpuQ(); gpuQ.stop(); gpuQ = next; gpuQ.start(); done.push('gpu'); }
  if (which.includes('calendar')) { fresh('./calendar'); const next = makeCalendar(); calendarMod.stop(); calendarMod = next; if (watchdogOn) calendarMod.start(); done.push('calendar'); }
  if (which.includes('apps')) { fresh('./apps'); const next = makeApps(); appsMod.stop(); appsMod = next; done.push('apps'); }
  if (which.includes('research')) {
    fresh('./research'); try { fresh(require('./harness').libPath('project')); } catch {}
    const next = makeResearch();
    if (next) { research?.stop?.(); research = next; if (watchdogOn) research.start(); done.push('research'); }
  }
  return done;
}
hub.reloadModules = reloadModules;

// ---------- notice board ----------
const NOTICE_FILE = path.join(__dirname, 'data', 'notices.md');
function readNotices(n = 20) {
  let t = ''; try { t = fs.readFileSync(NOTICE_FILE, 'utf8'); } catch { return []; }
  return t.split(/\n(?=- \[)/).filter((x) => x.startsWith('- [')).slice(-n).map((x) => x.trim());
}
async function postNotice({ text, to = 'all', boardOnly = false, fromPid = 0 }) {
  const at = new Date();
  const stamp = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')} ${at.toTimeString().slice(0, 5)}`;
  fs.mkdirSync(path.dirname(NOTICE_FILE), { recursive: true });
  if (!fs.existsSync(NOTICE_FILE)) fs.writeFileSync(NOTICE_FILE, '# 허브 공지\n\n');
  fs.appendFileSync(NOTICE_FILE, `- [${stamp}] ${text.replace(/\n+/g, ' ')}\n`);
  if (boardOnly || CONFIG.operator?.noticeDeliver !== true || !INSTANCE.notices) return { ok: true, sent: [] };
  const want = String(to).split(',').map((x) => x.trim()).filter(Boolean);
  const now = Date.now();
  const DORMANT_MS = hub.getDormantMs?.() || 60 * 60 * 1000;
  const isActive = (t, agent) => {
    const st = agent === 'codex' ? hub.codexStatus?.(t) : agent === 'agy' ? hub.agyStatus?.(t) : hub.claudeStatus?.(t);
    if (st === 'busy') return true;
    const lastActive = Math.max(Number(t.lastOutputAt) || 0, Number(t.lastInputAt) || 0, Number(t.meta?.spawnedAt) || 0);
    return !lastActive || (now - lastActive) < DORMANT_MS;
  };
  const targets = [...hub.terms.values()].filter((t) => {
    if (t.exited !== null || t.meta?.operator || t.meta?.projectTask) return false;
    if (fromPid && t.pid === fromPid) return false;
    const agent = hub.agentOf(t);
    if (!['claude', 'codex', 'agy'].includes(agent)) return false;
    if (!isActive(t, agent)) return false;
    return want.includes('all') || want.includes(`t:${t.id}`) || want.includes(t.id);
  });
  const msg = `[허브 공지 ${stamp.slice(11)}] ${text.replace(/\n+/g, ' ')} — 하던 작업은 그대로 이어가세요. (전체 공지: ccd notices)`;
  for (const t of targets) { t.proc.write(msg); await hub.sleep(hub.SUBMIT_DELAY); t.proc.write('\r'); }
  hub.overviewStale();
  return { ok: true, sent: targets.map((t) => `t:${t.id}`) };
}

// ---------- operator session ----------
const OPERATOR_DIR = path.join(__dirname, '..', 'operator');
const operatorTerm = () => [...hub.terms.values()].find((t) => t.meta?.operator && t.exited === null);
let operatorStarting = null;
let apiOperatorEnabled = false;
const operatorApiChat = () => CONFIG.operator?.agent === 'local' && apiOperatorEnabled
  ? hub.structuredChat.load(CONFIG.operator.apiChatId) : null;
function stopApiOperator() {
  const chat = operatorApiChat();
  apiOperatorEnabled = false;
  if (chat) hub.structuredChat.stop(chat);
}
function checkApiOperator(chat) {
  if (!chat || hub.structuredChat.activeStates()[chat.id]) return;
  const disk = fs.statfsSync(OPERATOR_DIR, { bigint: true });
  const terminals = [...hub.terms.values()].filter(term => term.exited === null).length;
  const free = Number(disk.bavail * disk.bsize / (1024n ** 3n));
  const prompt = `[관제 점검] 다음 Hub 측정값을 검토해 조치가 필요한 항목을 간단히 알려주세요. 추가 확인이 필요한 항목은 추측하지 마세요.
열린 터미널: ${terminals}개
관제 폴더 디스크 여유: ${free} GiB`;
  hub.structuredChat.send(chat, { text: prompt, revision: chat.messages.length, effort: 'auto' }, 'operator');
}
function saveOperatorConfig(patch = {}) {
  const prev = CONFIG.operator && typeof CONFIG.operator === 'object' ? CONFIG.operator : {};
  const next = { ...prev };
  if (patch.agent !== undefined) {
    next.agent = ['claude', 'codex', 'agy', 'local'].includes(patch.agent) ? patch.agent : 'claude';
    delete next.command;
  }
  if (typeof patch.serverId === 'string') next.serverId = patch.serverId.slice(0, 128);
  if (typeof patch.apiChatId === 'string') next.apiChatId = patch.apiChatId;
  if (patch.model !== undefined || patch.effort !== undefined) {
    const me = cleanModelEffort(patch.model ?? next.model, patch.effort ?? next.effort);
    if (next.agent === 'local' && typeof patch.model === 'string') next.model = patch.model.slice(0, 200);
    else if (me.model) next.model = me.model; else delete next.model;
    if (me.effort) next.effort = me.effort; else delete next.effort;
  }
  if (patch.enabled !== undefined) next.enabled = !!patch.enabled;
  if (patch.skipPermissions !== undefined) next.skipPermissions = !!patch.skipPermissions;
  if (patch.noticeDeliver !== undefined) next.noticeDeliver = !!patch.noticeDeliver;
  if (patch.checkEveryMin !== undefined) {
    const mins = Number(patch.checkEveryMin);
    if (Number.isFinite(mins) && mins >= 0) next.checkEveryMin = Math.min(1440, Math.round(mins));
  }
  CONFIG.operator = next;
  const tmp = CONFIG_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(CONFIG, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, CONFIG_FILE);
  return next;
}
function ensureOperator(force = false) {
  const oc = CONFIG.operator || {};
  if (operatorTerm()) return Promise.resolve(operatorTerm());
  if ((oc.enabled === false && !force) || (!INSTANCE.operator && !force) || operatorStarting) return Promise.resolve(null);
  operatorStarting = (async () => {
    if (oc.agent === 'local') {
      const { localDirectTarget } = require('./structured-local-direct');
      const target = await localDirectTarget(hub, oc.serverId, oc.model, 'auto');
      let chat = hub.structuredChat.load(oc.apiChatId);
      if (chat?.agent !== 'local' || chat.cwd !== fs.realpathSync(OPERATOR_DIR) ||
          chat.serverId !== target.server.id || chat.account !== target.model) {
        if (chat && hub.structuredChat.activeStates()[chat.id]) hub.structuredChat.stop(chat);
        const created = hub.structuredChat.create({ agent: 'local', cwd: OPERATOR_DIR, serverId: target.server.id,
          account: target.model }, { title: '관제 세션', messages: [] });
        saveOperatorConfig({ apiChatId: created.id });
        chat = hub.structuredChat.load(created.id);
      }
      apiOperatorEnabled = true;
      if (force || !chat.messages.length) checkApiOperator(chat);
      return { apiSessionId: chat.id };
    }
    const agent = ['claude', 'codex', 'agy'].includes(oc.agent) ? oc.agent : 'claude';
    const me = cleanModelEffort(oc.model, oc.effort);
    const dirKey = path.resolve(OPERATOR_DIR).toLowerCase();
    const prior = [...index.docs.values()].some((d) => (d.agent || 'claude') === agent && d.cwd && path.resolve(d.cwd).toLowerCase() === dirKey)
      || (agent === 'claude' && fs.existsSync(path.join(CLAUDE_DIR, 'projects', path.resolve(OPERATOR_DIR).replace(/[^A-Za-z0-9]/g, '-'))));
    const kickoff = '운영 매뉴얼을 읽고 "시작 점검"을 해 주세요.';
    let cmd, args;
    if (Array.isArray(oc.command) && oc.command.length) { cmd = oc.command[0]; args = oc.command.slice(1); }
    else if (agent === 'codex') ({ cmd, args } = hub.codexLaunch([...(hub.cliModelEffortArgs?.('codex', me.model, me.effort) || []), ...(prior ? ['resume', '--last'] : [kickoff])]));
    else if (agent === 'agy') {
      cmd = hub.agyExe();
      args = [...(prior ? ['--continue'] : []), ...(oc.skipPermissions === false ? [] : ['--dangerously-skip-permissions']), ...(hub.cliModelEffortArgs?.('agy', me.model, me.effort) || []), ...(prior ? [] : ['--prompt-interactive', kickoff])];
    } else {
      cmd = 'claude.exe';
      args = [...(prior ? ['--continue'] : []), ...(oc.skipPermissions === false ? [] : ['--dangerously-skip-permissions']), ...(hub.cliModelEffortArgs?.('claude', me.model, me.effort) || []), ...(prior ? [] : [kickoff])];
    }
    const t = hub.createTerm({ cwd: OPERATOR_DIR, cmd, args, title: '🛰 관제 세션', operator: true, agent, model: me.model, effort: me.effort });
    const favs = hub.loadFavs();
    if (!favs.includes(`term:${t.id}`)) fs.writeFileSync(hub.FAV_FILE, JSON.stringify([`term:${t.id}`, ...favs.filter((k) => !/^term:/.test(k) || hub.terms.has(k.slice(5)))]));
    console.log(`[operator] ${agent} started as t:${t.id}${prior ? ' (continuing its last conversation)' : ''}`);
    return t;
  })().catch((e) => { console.error('[operator]', e.message); return null; }).finally(() => { operatorStarting = null; });
  return operatorStarting;
}
Object.assign(hub, { readNotices, postNotice, OPERATOR_DIR, operatorTerm, operatorApiChat, stopApiOperator, ensureOperator, saveOperatorConfig });

// ---------- HTTP & WebSocket ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const STATIC = {
  '/office-preview.js':'public/office-preview.js',
  '/office-history.js':'public/office-history.js',
  '/office-versions.js':'public/office-versions.js',
  '/office.css':'node_modules/@univerjs/preset-sheets-core/lib/index.css',
  '/icon-192.png': 'public/icon-192.png',
  '/icon-512.png': 'public/icon-512.png',
  '/code-editor-tools.js': 'public/code-editor-tools.js',
  '/hub-event-client.js': 'public/hub-event-client.js',
  '/chat-progress.css': 'public/chat-progress.css',
  '/sakuga-select.css': 'public/sakuga-select.css',
  '/chat-progress-view.js': 'public/chat-progress-view.js', '/chat-progress-ui.js': 'public/chat-progress-ui.js',
  '/project-impact.js': 'public/project-impact.js',
  '/project-context.js': 'public/project-context.js', '/chat-navigation.js': 'public/chat-navigation.js',
  '/smart-evidence.js': 'public/smart-evidence.js', '/smart-actions.js': 'public/smart-actions.js',
  '/smart-diagnose.js': 'public/smart-diagnose.js', '/smart-tools.js': 'public/smart-tools.js',
  '/git-commit-files.js': 'public/git-commit-files.js',
  '/styles.css': 'public/styles.css', '/components.css': 'public/components.css', '/app-store.css': 'public/app-store.css',
  '/mobile-layout.css': 'public/mobile-layout.css', '/mobile-layout.js': 'public/mobile-layout.js',
  '/fonts/jetbrains-mono.woff2': 'public/fonts/jetbrains-mono.woff2',
  '/fonts/jetbrains-mono-italic.woff2': 'public/fonts/jetbrains-mono-italic.woff2',
  '/schedules.css': 'public/schedules.css', '/schedules-ui.js': 'public/schedules-ui.js',
  '/schedule-form.js': 'public/schedule-form.js', '/schedule-history.js': 'public/schedule-history.js',
  '/schedule-trigger.js': 'public/schedule-trigger.js', '/schedule-target.js': 'public/schedule-target.js',
  '/schedule-sync.js': 'public/schedule-sync.js',
  '/ui.js': 'public/ui.js', '/app-core.js': 'public/app-core.js', '/sidebar-ui.js': 'public/sidebar-ui.js',
  '/project-run-visibility.js': 'public/project-run-visibility.js',
  '/project-run-history-ui.js': 'public/project-run-history-ui.js',
  '/workspace-badges.js': 'public/workspace-badges.js', '/workspace-folder-edit.js': 'public/workspace-folder-edit.js',
  '/workspace-folder-detail.js': 'public/workspace-folder-detail.js', '/workspace-panel.js': 'public/workspace-panel.js',
  '/workspace-trust-ui.js': 'public/workspace-trust-ui.js',
  '/home-terms-ui.js': 'public/home-terms-ui.js', '/terminals-ui.js': 'public/terminals-ui.js',
  '/tool-activity-ui.js': 'public/tool-activity-ui.js',
  '/tool-stream-ui.js': 'public/tool-stream-ui.js',
  '/subagent-viewer.js': 'public/subagent-viewer.js',
  '/files-artifacts.js': 'public/files-artifacts.js', '/chat-composer.js': 'public/chat-composer.js',
  '/gemini-chat-ui.js': 'public/gemini-chat-ui.js', '/gemini-chat-settings.js': 'public/gemini-chat-settings.js',
  '/structured-message-display.js': 'public/structured-message-display.js',
  '/structured-delivery.js': 'public/structured-delivery.js',
  '/structured-chat-ui.js': 'public/structured-chat-ui.js',
  '/structured-sandbox-ui.js': 'public/structured-sandbox-ui.js',
  '/chat-queue-ui.js': 'public/chat-queue-ui.js',
  '/terminal-chat-controls.js': 'public/terminal-chat-controls.js',
  '/android-test-ui.js': 'public/android-test-ui.js',
  '/artifact-review-history.js': 'public/artifact-review-history.js',
  '/slash-commands.js': 'public/slash-commands.js', '/slash-actions.js': 'public/slash-actions.js',
  '/slash-picker.js': 'public/slash-picker.js', '/slash-picker.css': 'public/slash-picker.css',
  '/memory-controls.js': 'public/memory-controls.js',
  '/memory-graph.js': 'public/memory-graph.js',
  '/chat-ui.js': 'public/chat-ui.js', '/chat-work-card.js': 'public/chat-work-card.js',
  '/project-verification-ui.js': 'public/project-verification-ui.js',
  '/project-candidates-ui.js': 'public/project-candidates-ui.js',
  '/git-range-ui.js': 'public/git-range-ui.js',
  '/preview-actions.js': 'public/preview-actions.js', '/preview-figure.js': 'public/preview-figure.js',
  '/preview-lab.js': 'public/preview-lab.js', '/preview-lab.css': 'public/preview-lab.css',
  '/chat-work-html.js': 'public/chat-work-html.js',
  '/chat-work-data.js': 'public/chat-work-data.js', '/usage-ui.js': 'public/usage-ui.js',
  '/gpu-time.js': 'public/gpu-time.js',
  '/switch-gpu-ui.js': 'public/switch-gpu-ui.js', '/research-ui.js': 'public/research-ui.js',
  '/dock.js': 'public/dock.js', '/preview.js': 'public/preview.js', '/vault-fields.js': 'public/vault-fields.js', '/vault.js': 'public/vault.js', '/apps-ui.js': 'public/apps-ui.js', '/app-store-ui.js': 'public/app-store-ui.js',
  '/projects.js': 'public/projects.js', '/project-forms.js': 'public/project-forms.js', '/project-plan-form.js': 'public/project-plan-form.js',
  '/project-leader-ui.js': 'public/project-leader-ui.js',
  '/project-plan-capacity.js': 'public/project-plan-capacity.js',
  '/project-review-settings-ui.js': 'public/project-review-settings-ui.js',
  '/project-execution-ui.js': 'public/project-execution-ui.js',
  '/project-dependency-ui.js': 'public/project-dependency-ui.js',
  '/project-reply-ui.js': 'public/project-reply-ui.js',
  '/project-board.js': 'public/project-board.js', '/project-task-form.js': 'public/project-task-form.js', '/project-flow.js': 'public/project-flow.js',
  '/project-time-rows.js': 'public/project-time-rows.js', '/project-timeline.js': 'public/project-timeline.js',
  '/project-time-totals.js': 'public/project-time-totals.js',
  '/project-harness-ui.js': 'public/project-harness-ui.js', '/project-refs-ui.js': 'public/project-refs-ui.js', '/project-floorplan.js': 'public/project-floorplan.js', '/git-review-ui.js': 'public/git-review-ui.js', '/session-share-ui.js': 'public/session-share-ui.js', '/automation-ui.js': 'public/automation-ui.js', '/compare-ui.js': 'public/compare-ui.js', '/backup-ui.js': 'public/backup-ui.js', '/relay-ui.js': 'public/relay-ui.js', '/project-git.js': 'public/project-git.js', '/hub-ops-ui.js': 'public/hub-ops-ui.js', '/code-workspace-ui.js': 'public/code-workspace-ui.js', '/interactive-ux.js': 'public/interactive-ux.js', '/project-terminals.js': 'public/project-terminals.js', '/projects.css': 'public/projects.css',
  '/xterm.js': 'node_modules/@xterm/xterm/lib/xterm.js', '/xterm.css': 'node_modules/@xterm/xterm/css/xterm.css',
  '/addon-fit.js': 'node_modules/@xterm/addon-fit/lib/addon-fit.js', '/mermaid.js': 'node_modules/mermaid/dist/mermaid.min.js',
  '/chbook-rows.js': 'public/chbook-rows.js',
  '/preview-history.js': 'public/preview-history.js',
  '/candidate-targets.js': 'public/candidate-targets.js',
  '/candidate-refine.js': 'public/candidate-refine.js',
  '/candidate-combine.js': 'public/candidate-combine.js',
  '/candidate-suggestion.js': 'public/candidate-suggestion.js',
  '/candidate-record.js': 'public/candidate-record.js',
  '/candidate-screen.js': 'public/candidate-screen.js',
  '/forge-ui.js': 'public/forge-ui.js',
  '/chbook-ui.js': 'public/chbook-ui.js',
  '/hub-update-ui.js': 'public/hub-update-ui.js',
  '/sakuga-core.js': 'public/sakuga-core.js',
  '/sakuga-controls.js': 'public/sakuga-controls.js',
  '/sakuga-preview.js': 'public/sakuga-preview.js',
  '/sakuga-hub.js': 'public/sakuga-hub.js',
  '/converter-suite.js': 'public/converter-suite.js',
  '/filee-panel.js': 'public/filee-panel.js',
  '/convert-dialog.js': 'public/convert-dialog.js',
  '/file-converter.js': 'public/file-converter.js',
  '/plugin-host.js': 'public/plugin-host.js',
  '/icon-claude.png': 'public/icon-claude.png', '/icon-openai.png': 'public/icon-openai.png',
};

const uiRelease = require('./ui-release')({
  root: __dirname, i18n: I18N, pageTags: () => hub.plugins.pageTags(),
  routes: { ...STATIC, '/':'public/index.html', '/app.js':'public/app.js', '/calendar.js':'public/calendar.js' },
  onChange({revision,issue}) {
    hub.uiRevision = revision;
    hub.uiIssue = issue;
    if (issue) console.warn('[ui] update held', issue);
    hub.overviewStale?.();
    hub.publishEvent?.('overview', {});
  },
});

const GZIP_MIN_BYTES = 1024;
const STATIC_CACHE = new Map();
function acceptsGzip(req) {
  const ae = req?.headers?.['accept-encoding'];
  return typeof ae === 'string' && /(?:^|,)\s*gzip(?:\s*;\s*q=(?:1(?:\.0*)?|0\.\d*[1-9]\d*))?(?:\s*,|$)/i.test(ae);
}
function etagMatches(header, etag) {
  if (!header || !etag) return false;
  const clean = (s) => String(s).trim().replace(/^W\//i, '');
  const target = clean(etag);
  return String(header).split(',').some((part) => {
    const p = part.trim();
    return p === '*' || clean(p) === target;
  });
}
function isCompressibleMime(mime) {
  return /^(?:text\/|application\/(?:javascript|json|xml)|image\/svg\+xml)/i.test(String(mime || ''));
}
const STATIC_CACHE_MAX_BYTES = 24 * 1024 * 1024;
let staticCacheBytes = 0;
function cachedStaticAsset(key, buf, compressible) {
  let entry = STATIC_CACHE.get(key);
  if (entry) {
    // Refresh LRU position
    STATIC_CACHE.delete(key);
    STATIC_CACHE.set(key, entry);
    return entry;
  }
  const etag = `W/"${crypto.createHash('sha1').update(buf).digest('base64url').slice(0, 16)}"`;
  let gz = null;
  if (compressible && buf.length >= GZIP_MIN_BYTES) {
    const zipped = zlib.gzipSync(buf, { level: 4 });
    if (zipped.length < buf.length) gz = zipped;
  }
  const bytes = buf.length + (gz ? gz.length : 0);
  entry = { etag, buf, gz, bytes };
  while (STATIC_CACHE.size > 0 && (STATIC_CACHE.size >= 300 || staticCacheBytes + bytes > STATIC_CACHE_MAX_BYTES)) {
    const oldestKey = STATIC_CACHE.keys().next().value;
    const oldest = STATIC_CACHE.get(oldestKey);
    STATIC_CACHE.delete(oldestKey);
    staticCacheBytes = Math.max(0, staticCacheBytes - (oldest?.bytes || 0));
  }
  STATIC_CACHE.set(key, entry);
  staticCacheBytes += bytes;
  return entry;
}

function send(res, code, obj) {
  if (res.destroyed || res.writableEnded || res.headersSent) return;
  if (obj && typeof obj === 'object' && I18N.language() === 'en') {
    for (const k of ['error', 'note', 'warning', 'hint']) if (typeof obj[k] === 'string') obj[k] = I18N.msg(obj[k]);
    if (Array.isArray(obj.steps)) obj.steps = obj.steps.map(I18N.msg);
  }
  const data = JSON.stringify(obj);
  const buf = Buffer.from(data);
  if (buf.length >= GZIP_MIN_BYTES && acceptsGzip(res.req)) {
    const finishGzip = (gz) => {
      if (res.destroyed || res.writableEnded || res.headersSent) return;
      if (gz && gz.length < buf.length) {
        res.writeHead(code, {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
          'content-encoding': 'gzip',
          'vary': 'Accept-Encoding',
          'content-length': gz.length,
        });
        return res.end(gz);
      }
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
      res.end(buf);
    };
    if (buf.length >= 65536) {
      zlib.gzip(buf, { level: 4 }, (err, gz) => finishGzip(err ? null : gz));
      return;
    }
    return finishGzip(zlib.gzipSync(buf, { level: 4 }));
  }
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
  res.end(buf);
}
function body(req) {
  return new Promise((resolve) => {
    const chunks = []; req.on('data', (d) => chunks.push(d));
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { resolve({}); } });
  });
}
const {isGuest}=require('./quick-gate');
const RELAY_INTERNAL_SECRET = crypto.randomBytes(24).toString('hex');
function isRelayReq(req) {
  const addr = req.socket?.remoteAddress || '';
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(addr)) return false;
  const supplied = String(req.headers?.['x-hub-relay-internal'] || '');
  if (supplied.length !== RELAY_INTERNAL_SECRET.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(supplied, 'utf8'), Buffer.from(RELAY_INTERNAL_SECRET, 'utf8')); }
  catch { return false; }
}
function relayRole(req) {
  return req.headers?.['x-hub-relay-role'] === 'readonly' ? 'readonly' : 'full';
}
function hasValidSessionCookie(req) {
  const raw = req.headers?.cookie;
  if (!raw) return false;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    if (k !== 'hub_tok') continue;
    const v = part.slice(eq + 1).trim();
    if (v.length !== COOKIE_TOKEN.length) return false;
    try {
      return crypto.timingSafeEqual(Buffer.from(v, 'utf8'), Buffer.from(COOKIE_TOKEN, 'utf8'));
    } catch { return false; }
  }
  return false;
}
function buildSessionCookieHeader(req) {
  const secure = req.headers?.['x-forwarded-proto'] === 'https' || !!req.socket?.encrypted;
  return `hub_tok=${COOKIE_TOKEN}; HttpOnly; SameSite=Strict; Path=/${secure ? '; Secure' : ''}`;
}
function authed(req, url) {
  if (isRelayReq(req)) {
    if (relayRole(req) === 'readonly' && !['GET', 'HEAD'].includes(req.method || 'GET')) return false;
    return true;
  }
  if(isGuest(req))return req.headers['x-token']==='quick-session'||url.searchParams.get('t')==='quick-session';
  const origin = req.headers.origin;
  if (origin && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) return false;
  if (url.searchParams.get('t') === TOKEN || req.headers['x-token'] === TOKEN) return true;
  if (hasValidSessionCookie(req)) return true;
  return false;
}
hub.logServerError = logServerError;
hub.sessionCiWatch = require('./session-ci-watch').createSessionCiWatch(hub, path.join(__dirname, 'data', 'session-ci-watch.json'));
setInterval(() => { hub.sessionCiWatch.tick().catch((err) => logServerError('session-ci-watch', err)); }, 60_000).unref?.();
const getAutomationRoutes = () => (hub._automationRoutes ||= require('./routes-automation').createAutomationRoutes({
  hub, baseDir: __dirname, send, body, authed,
  local: (r) => require('./schedule-api-input').localAccess(r),
}));
// Initialize automation routes after boot so session chain ticks run automatically.
setTimeout(() => { try { getAutomationRoutes(); } catch (err) { logServerError('automation-init', err); } }, 3000).unref?.();
hub.chbookRelay = require('./chbook-relay-client').createCHBookRelayClient({
  hub, port: PORT, internalSecret: RELAY_INTERNAL_SECRET,
});
hub.authorizeRelayApp = (req) => isRelayReq(req) && authed(req);
hub.chbookRelay.startIfEnabled();

const hubEvents = require('./hub-events').createHubEvents();
hub.publishEvent = hubEvents.publish;
hub.aiDelegation = require('./ai-delegation').createAiDelegation({ baseDir: __dirname, publishEvent: hub.publishEvent });
const webhookNotifier = require('./hub-webhooks').makeWebhookNotifier(
  PORT === DEFAULT_PORT ? CONFIG.webhooks : {},
  fetch,
  { storePath: PORT === DEFAULT_PORT ? path.join(__dirname, 'data', 'webhooks.json') : '' },
);
hub.notifyWebhook = webhookNotifier.send;
hub.webhookNotifier = webhookNotifier;
hub.googleBenefits = require('./google-benefits').createGoogleBenefitsService({ baseDir: __dirname });
hub.watchEventGit = require('./hub-event-sampling').watchHubEvents({
  events: hubEvents,
  overview: sessionRoutes.overviewSnapshot,
  gpu: () => gpuQ.snapshot(),
  recent: () => index.recent(100, false, '', projects.hidden(), projects.sessionOwners()),
  notify: webhookNotifier,
  push: hub.sessionPush,
});

const { writeInteractiveTerm } = require('./interactive-term-input');
hub.writeInteractiveTerm = (t, data) => writeInteractiveTerm(hub, t, data);

function buildUiBundle(kind, version) {
  const indexHtml = uiRelease.text('/', version);
  if (!indexHtml) return null;
  const tagRe = kind === 'js'
    ? /<script\s+src="(\/[^"?#]+\.js)(?:\?[^"]*)?"\s*><\/script>/gi
    : /<link\s+rel="stylesheet"\s+href="(\/[^"?#]+\.css)(?:\?[^"]*)?"\s*>/gi;
  const routes = [];
  for (const m of indexHtml.matchAll(tagRe)) routes.push(m[1]);
  if (!routes.length) return null;
  const cacheKey = `bundle:${kind}:${hub.uiRevision || ''}:${version || ''}`;
  const existing = STATIC_CACHE.get(cacheKey);
  if (existing) return existing;
  const parts = [];
  for (const route of routes) {
    let src = uiRelease.text(route, version);
    if (src == null) {
      const rel = STATIC[route] || (route.startsWith('/plugins/') ? route.slice(1) : 'public' + route);
      try { src = fs.readFileSync(path.join(__dirname, rel), 'utf8'); } catch { return null; }
    }
    parts.push(kind === 'js' ? `/* ${route} */\n${src}\n;` : `/* ${route} */\n${src}`);
  }
  let joined = parts.join('\n');
  try {
    const esbuild = require('esbuild');
    const transformed = esbuild.transformSync(joined, {
      loader: kind,
      minify: true,
      target: 'es2020',
      legalComments: 'none',
    });
    if (transformed?.code && transformed.code.length < joined.length) joined = transformed.code;
  } catch (err) {
    logServerError(`bundle-minify:${kind}`, err);
  }
  const buf = Buffer.from(joined);
  return cachedStaticAsset(cacheKey, buf, true);
}
function rewriteIndexWithBundles(html, version) {
  const vq = version ? `?v=${encodeURIComponent(version)}` : '';
  const jsRe = /<script\s+src="\/[^"?#]+\.js(?:\?[^"]*)?"\s*><\/script>/gi;
  const cssRe = /<link\s+rel="stylesheet"\s+href="\/[^"?#]+\.css(?:\?[^"]*)?"\s*>/gi;
  let out = html;
  const jsBundle = buildUiBundle('js', version);
  if (jsBundle) {
    const jsVer = vq ? `${vq}&h=${jsBundle.etag.replace(/[^A-Za-z0-9]/g, '').slice(0, 12)}` : `?h=${jsBundle.etag.replace(/[^A-Za-z0-9]/g, '').slice(0, 12)}`;
    const jsMatches = [...out.matchAll(jsRe)];
    if (jsMatches.length > 1) {
      let inserted = false;
      out = out.replace(jsRe, () => {
        if (!inserted) { inserted = true; return `<script src="/hub-bundle.js${jsVer}"></script>`; }
        return '';
      });
    }
  }
  const cssBundle = buildUiBundle('css', version);
  if (cssBundle) {
    const cssVer = vq ? `${vq}&h=${cssBundle.etag.replace(/[^A-Za-z0-9]/g, '').slice(0, 12)}` : `?h=${cssBundle.etag.replace(/[^A-Za-z0-9]/g, '').slice(0, 12)}`;
    const cssMatches = [...out.matchAll(cssRe)];
    if (cssMatches.length > 1) {
      let inserted = false;
      out = out.replace(cssRe, () => {
        if (!inserted) { inserted = true; return `<link rel="stylesheet" href="/hub-bundle.css${cssVer}">`; }
        return '';
      });
    }
  }
  return out;
}

const server = http.createServer((req,res)=>{
  res.on('error',err=>{
    if(!['ECONNRESET','EPIPE'].includes(err.code))logServerError('http-response',err);
  });
  handleRequest(req,res).catch(err=>{
    logServerError('http-request',err);
    if(res.headersSent)res.destroy();
    else send(res,500,{error:'Request failed'});
  });
});
const quickTunnel=require('./quick-tunnel')(server);
server.on('close',()=>{quickTunnel.stop();hub.chbookRelay?.stop?.();});
async function handleRequest(req, res) {
  let url;
  try { url=new URL(req.url, `http://${req.headers.host}`); }
  catch { return send(res,400,{error:'Invalid URL'}); }
  const p = url.pathname;
  if (p === '/office-editor.js') return require('./office-bundle')(req,res);
  if (p === '/hub-bundle.js' || p === '/hub-bundle.css') {
    const kind = p.endsWith('.js') ? 'js' : 'css';
    const entry = buildUiBundle(kind, url.searchParams.get('v'));
    if (!entry) return send(res, 404, { error: 'bundle unavailable' });
    if (etagMatches(req.headers['if-none-match'], entry.etag)) {
      res.writeHead(304, { etag: entry.etag, 'cache-control': 'no-cache', vary: 'Accept-Encoding' });
      return res.end();
    }
    const useGzip = acceptsGzip(req) && entry.gz;
    const payload = useGzip ? entry.gz : entry.buf;
    const headers = {
      'content-type': kind === 'js' ? 'application/javascript; charset=utf-8' : 'text/css; charset=utf-8',
      etag: entry.etag,
      'cache-control': 'no-cache',
      vary: 'Accept-Encoding',
      'content-length': payload.length,
    };
    if (useGzip) headers['content-encoding'] = 'gzip';
    res.writeHead(200, headers);
    return res.end(payload);
  }
  if (p === '/sw.js') {
    const absSw = path.join(__dirname, 'public', 'sw.js');
    try {
      const raw = await fs.promises.readFile(absSw, 'utf8');
      const fixedUrl = hub.chbookRelay?.getFixedUrlSync?.() || '';
      const patched = raw.replace(
        "const DEFAULT_RELAY_FIXED_URL = '';",
        () => `const DEFAULT_RELAY_FIXED_URL = ${JSON.stringify(fixedUrl)};`,
      );
      const buf = Buffer.from(patched, 'utf8');
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-cache',
        'service-worker-allowed': '/',
        'x-content-type-options': 'nosniff',
        'content-length': buf.length,
      });
      return res.end(buf);
    } catch { return send(res, 404, { error: 'sw not found' }); }
  }
  if (p === '/' || STATIC[p] || p === '/app.js' || p === '/calendar.js' || p === '/manifest.json' || p === '/icon.svg') {
    const file = p === '/' ? 'public/index.html' : STATIC[p] || 'public' + p;
    const text = uiRelease.text(p, url.searchParams.get('v'));
    if (p === '/' && !text) {
      res.writeHead(503, { 'content-type':'text/plain; charset=utf-8', 'cache-control':'no-store' });
      return res.end('Hub UI unavailable: ' + hub.uiIssue);
    }
    const local = p === '/' && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && new RegExp(`^(127\\.0\\.0\\.1|localhost|\\[::1\\]):${PORT}$`).test(req.headers.host || '');
    const mime = MIME[path.extname(file)] || 'application/octet-stream';
    const compressible = isCompressibleMime(mime);
    const useGzip = compressible && acceptsGzip(req);
    if (p === '/') {
      const hostDevice = !isGuest(req) && !isRelayReq(req) && require('./artifacts').onHostDevice(req);
      const bundled = rewriteIndexWithBundles(text, url.searchParams.get('v'))
        .replace('<head>', `<head><script>window.HUB_FILE_HOST=${hostDevice}</script>`);
      const html = isRelayReq(req)
        ? bundled.replace('<head>', '<head><script>window.QUICK_TUNNEL=true;window.HUB_RELAY=true;window.LOCAL_TOKEN="relay-session"</script>')
        : isGuest(req)
          ? bundled.replace('<head>', '<head><script>window.QUICK_TUNNEL=true;window.LOCAL_TOKEN="quick-session"</script>')
          : local
            ? bundled.replace('<head>', () => `<head><script>window.LOCAL_TOKEN=${JSON.stringify(TOKEN)}</script>`)
            : bundled;
      const buf = Buffer.from(html);
      const htmlHeaders = { 'content-type': mime, 'cache-control': 'no-store, no-cache, must-revalidate, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', vary: 'Accept-Encoding' };
      if (!isGuest(req) && !isRelayReq(req) && local) htmlHeaders['set-cookie'] = buildSessionCookieHeader(req);
      if (useGzip && buf.length >= GZIP_MIN_BYTES) {
        const gz = zlib.gzipSync(buf, { level: 4 });
        res.writeHead(200, { ...htmlHeaders, 'content-encoding': 'gzip', 'content-length': gz.length });
        return res.end(gz);
      }
      res.writeHead(200, { ...htmlHeaders, 'content-length': buf.length });
      return res.end(buf);
    }
    if (text != null) {
      const buf = Buffer.from(text);
      const cacheKey = `ui:${p}:${hub.uiRevision || ''}:${url.searchParams.get('v') || ''}:${buf.length}`;
      const entry = cachedStaticAsset(cacheKey, buf, compressible);
      if (etagMatches(req.headers['if-none-match'], entry.etag)) {
        res.writeHead(304, { etag: entry.etag, 'cache-control': 'no-cache', vary: 'Accept-Encoding' });
        return res.end();
      }
      const payload = useGzip && entry.gz ? entry.gz : entry.buf;
      const headers = { 'content-type': mime, etag: entry.etag, 'cache-control': 'no-cache', vary: 'Accept-Encoding', 'content-length': payload.length };
      if (useGzip && entry.gz) headers['content-encoding'] = 'gzip';
      res.writeHead(200, headers);
      return res.end(payload);
    }
    const absFile = path.join(__dirname, file);
    let st;
    try { st = await fs.promises.stat(absFile); } catch { return send(res, 404, { error: 'not found' }); }
    const diskEtag = `W/"${st.size.toString(16)}-${Math.trunc(st.mtimeMs).toString(16)}"`;
    if (etagMatches(req.headers['if-none-match'], diskEtag)) {
      res.writeHead(304, { etag: diskEtag, 'cache-control': 'no-cache', vary: 'Accept-Encoding' });
      return res.end();
    }
    if (compressible && st.size <= 5 * 1024 * 1024) {
      const cacheKey = `disk:${absFile}:${diskEtag}`;
      let entry = STATIC_CACHE.get(cacheKey);
      if (!entry) {
        const buf = await fs.promises.readFile(absFile);
        entry = cachedStaticAsset(cacheKey, buf, true);
        entry.etag = diskEtag;
      }
      const payload = useGzip && entry.gz ? entry.gz : entry.buf;
      const headers = { 'content-type': mime, etag: diskEtag, 'cache-control': 'no-cache', vary: 'Accept-Encoding', 'content-length': payload.length };
      if (useGzip && entry.gz) headers['content-encoding'] = 'gzip';
      res.writeHead(200, headers);
      return res.end(payload);
    }
    res.writeHead(200, { 'content-type': mime, etag: diskEtag, 'cache-control': 'no-cache', vary: 'Accept-Encoding', 'content-length': st.size });
    return fs.createReadStream(absFile).on('error', () => res.destroy()).pipe(res);
  }
  if (p.startsWith('/local-proxy/')) {
    const lm = /^\/local-proxy\/(\d{4,5})\/([A-Za-z0-9-]+)(\/.*)?$/.exec(p);
    if (!lm) return send(res, 400, { error: 'invalid local proxy path' });
    const port = Number(lm[1]);
    const tok = lm[2];
    const origin = req.headers.origin;
    const originOk = !origin || origin === `http://${req.headers.host}` || origin === `https://${req.headers.host}`;
    const tokOk = isRelayReq(req) ? tok === 'relay-session' : isGuest(req) ? tok === 'quick-session' : (tok === TOKEN && originOk);
    if (!tokOk) return send(res, 401, { error: 'bad token' });
    if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === Number(hub.ptyPort)) {
      return send(res, 403, { error: 'port not allowed' });
    }
    if (!lm[3]) {
      res.writeHead(302, { location: `${p}/${url.search}`, 'cache-control': 'no-store' });
      return res.end();
    }
    const base = `/local-proxy/${port}/${tok}`;
    const pathAndQuery = `${lm[3]}${url.search}`;
    const headers = { ...req.headers, host: `127.0.0.1:${port}` };
    delete headers.origin; delete headers.referer; delete headers['accept-encoding'];
    const up = http.request({ hostname: '127.0.0.1', port, path: pathAndQuery, method: req.method, headers }, (r) => {
      const h = { ...r.headers };
      delete h.connection;
      delete h['x-frame-options'];
      if (typeof h.location === 'string') {
        const loc = h.location.replace(new RegExp(`^http://(?:127\\.0\\.0\\.1|localhost):${port}(?=/|$)`, 'i'), '');
        if (loc.startsWith('/')) h.location = base + loc;
      }
      if (!/text\/html/i.test(h['content-type'] || '')) {
        res.writeHead(r.statusCode, h);
        return r.pipe(res);
      }
      let html = '';
      r.setEncoding('utf8');
      r.on('data', (d) => { html += d; });
      r.on('end', () => {
        const shim = `<script>(function(){var B=${JSON.stringify(base)};function fx(u){return typeof u==='string'&&u.charAt(0)==='/'&&u.charAt(1)!=='/'&&u.indexOf(B+'/')!==0?B+u:u}`
          + 'var f=window.fetch;window.fetch=function(u,o){return f.call(this,fx(u),o)};'
          + 'var E=window.EventSource;if(E){window.EventSource=function(u,o){return new E(fx(u),o)};window.EventSource.prototype=E.prototype}'
          + 'var X=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=fx(u);return X.apply(this,arguments)};'
          + "var d=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');Object.defineProperty(HTMLImageElement.prototype,'src',{set:function(v){d.set.call(this,fx(v))},get:function(){return d.get.call(this)}});"
          + '})();</script>';
        html = html.replace(/(\s(?:src|href|action)=["'])\/(?!\/)/g, `$1${base}/`).replace(/<head[^>]*>/i, (m) => m + shim);
        delete h['content-length'];
        res.writeHead(r.statusCode, h);
        res.end(html);
      });
    });
    up.on('error', (e) => {
      if (!res.headersSent) send(res, 502, { error: `127.0.0.1:${port} 서버에 연결할 수 없습니다: ${e.message}` });
    });
    if (req.method === 'GET' || req.method === 'HEAD') up.end(); else req.pipe(up);
    return;
  }
  if (await hub.plugins.handlePage(p, url, req, res, send)) return;
  if (!p.startsWith('/api/')) return send(res, 404, { error: 'not found' });
  if (p === '/api/session/subagent-hook' && req.method === 'POST') {
    return hookTransport.handleNativeHook(req, res, body, send);
  }
  if (p === '/api/calendar/google/callback') return calendarMod.oauthCallback(url, res).catch((e) => send(res, 500, { error: e.message }));
  if (p === '/api/drive/google/callback') return driveMod.oauthCallback(url, res).catch((e) => send(res, 500, { error: e.message }));
  if (await workspaceFolderRoutes(p, url, req, res, send, authed)) return;
  if (await scheduleRoutes(p, url, req, res, send, authed)) return;
  if (p.startsWith('/api/triggers/webhook/') && await getAutomationRoutes().handleWebhook(p, req, res)) return;
  if (!authed(req, url)) return send(res, 401, { error: 'bad token' });
  if (p === '/api/hud-control') {
    if (req.method !== 'POST' || isGuest(req) || req.headers['sec-fetch-site'] === 'cross-site' ||
        !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return send(res,403,{error:'허브 전체 권한이 필요합니다.'});
    try {
      const input = await require('./verification-runs').readVerificationBody(req,52*1024);
      const device = require('./android-test-device').createAndroidTestDevice();
      return send(res,200,await require('./hud-actions')(input,device));
    } catch (error) {
      return send(res,400,{error:error.status === 409 ? error.message : '실행 대상과 기기 연결을 확인하세요.'});
    }
  }
  if (p === '/api/artifacts/open-native' &&
      (isGuest(req) || isRelayReq(req) || !require('./artifacts').onHostDevice(req)))
    return send(res, 403, { error: '허브 PC에서만 파일을 직접 열 수 있습니다.' });
  if (p === '/api/converter-kit') {
    if (isGuest(req) || req.headers['sec-fetch-site'] === 'cross-site') return send(res,403,{});
    return require('./convert-kit')(req,res,url,send,isRelayReq(req));
  }
  if (p === '/api/auth/cookie' && req.method === 'GET') {
    if (!isGuest(req) && (url.searchParams.get('t') === TOKEN || req.headers['x-token'] === TOKEN)) {
      res.setHeader('Set-Cookie', buildSessionCookieHeader(req));
    }
    return send(res, 200, { ok: true, cookie: hasValidSessionCookie(req) || (!isGuest(req) && (url.searchParams.get('t') === TOKEN || req.headers['x-token'] === TOKEN)) });
  }
  if (p === '/api/system/memory' && req.method === 'GET') {
    const mem = process.memoryUsage();
    const mb = (n) => Math.round((n / (1024 * 1024)) * 10) / 10;
    const liveTerms = [...(hub.terms?.values?.() || [])].filter((t) => t && t.exited === null).length;
    return send(res, 200, {
      ok: true,
      rssMB: mb(mem.rss),
      heapUsedMB: mb(mem.heapUsed),
      heapTotalMB: mb(mem.heapTotal),
      staticCacheEntries: STATIC_CACHE.size,
      staticCacheMB: mb(staticCacheBytes),
      indexedDocs: index.docs?.size || 0,
      liveTerms,
    });
  }
  if (p === '/api/system/storage' && req.method === 'GET') {
    const targets = [
      { id: 'uploads', dir: path.join(__dirname, 'uploads') },
      { id: 'agy-logs', dir: path.join(__dirname, 'data', 'agy-logs') },
      { id: 'code-history', dir: path.join(__dirname, 'data', 'code-history') },
      { id: 'office-cache', dir: path.join(__dirname, 'data', '.office-cache') },
    ];
    const scanDir = async (dir) => {
      let bytes = 0, files = 0;
      const stack = [dir];
      while (stack.length) {
        const cur = stack.pop();
        let ents;
        try { ents = await fs.promises.readdir(cur, { withFileTypes: true }); } catch { continue; }
        for (const ent of ents) {
          const full = path.join(cur, ent.name);
          if (ent.isDirectory()) stack.push(full);
          else if (ent.isFile()) {
            try { const st = await fs.promises.stat(full); bytes += st.size; files++; } catch {}
          }
        }
      }
      return { bytes, files };
    };
    const items = await Promise.all(targets.map(async (t) => ({ id: t.id, ...(await scanDir(t.dir)) })));
    return send(res, 200, { ok: true, items });
  }
  if (p === '/api/system/storage/cleanup' && req.method === 'POST') {
    const b = await body(req);
    const cacheDir = path.join(__dirname, 'data', '.office-cache');
    const days = Math.max(0, Math.min(365, Math.floor(Number(b?.days) || 30)));
    const dryRun = Boolean(b?.dryRun);
    const cutoff = days > 0 ? Date.now() - days * 86400_000 : Infinity;
    let removedFiles = 0, freedBytes = 0;
    let ents;
    try { ents = await fs.promises.readdir(cacheDir, { withFileTypes: true }); } catch { ents = []; }
    for (const ent of ents) {
      if (!ent.isFile()) continue;
      const full = path.join(cacheDir, ent.name);
      try {
        const st = await fs.promises.stat(full);
        if (st.mtimeMs < cutoff) {
          if (!dryRun) await fs.promises.unlink(full);
          removedFiles++;
          freedBytes += st.size;
        }
      } catch {}
    }
    return send(res, 200, { ok: true, dryRun, days, targets: ['office-cache'], removedFiles, freedBytes });
  }
  if(p==='/api/remote/quick'){
    if(CONFIG.remote==='off'||PORT!==DEFAULT_PORT||!require('./schedule-api-input').localAccess(req)
      ||req.headers['x-token']!==TOKEN||req.headers['x-forwarded-for']||req.headers['tailscale-user-login'])
      return send(res,403,{error:'기본 Hub PC에서만 사용할 수 있습니다.'});
    if(req.method==='POST'){
      const data=await body(req);
      if(data?.action==='stop')quickTunnel.stop();
      else if(data?.action==='reconnect'){
        try{quickTunnel.reconnect(data.url)}catch(e){return send(res,409,{error:e.message})}
      }
      else if(data?.action==='start'){
        try{quickTunnel.start(data.minutes)}catch(e){return send(res,409,{error:e.message})}
      }else return send(res,400,{error:'잘못된 요청입니다.'});
    }else if(req.method!=='GET')return send(res,405,{});
    const info=quickTunnel.status();
    if(info.code&&url.searchParams.has('qr'))info.qr=await require('qrcode').toDataURL(info.url,{width:200});
    return send(res,200,info);
  }
  if (p==='/api/overview' && req.method==='GET') res.once('finish',()=>{
    if(res.statusCode===200)recovery.api();
  });
  if (p === '/api/events' && req.method === 'GET') return hubEvents.connect(req, res);
  if (req.method === 'POST') hub.overviewStale();

  try {
    if (p === '/api/work-summary' && req.method === 'GET') {
      return send(res, 200, await require('./work-summary').read(req, hub, scheduleEngine?.snapshot()));
    }
    if (await hub.plugins.handleApi(p, url, req, res, body, send)) return;
    if (await chatProgressRoutes(p, url, req, res, body, send)) return;
    if (await geminiChatRoutes(p, url, req, res, body, send)) return;
    if (await sandboxRoutes(p, url, req, res, body, send)) return;
    if (await androidTestRoutes(p, url, req, res, send)) return;
    if (await previewRoutes(p, req, res, send)) return;
    if (await structuredChatRoutes(p, url, req, res, body, send)) return;
    if (await projectRoutes.handleProjectRoutes(p, url, req, res, body, send, authed)) return;
    if (p.startsWith('/api/share/')) {
      hub._shareRoutes ||= require('./routes-share').createShareRoutes({
        hub, baseDir: __dirname, token: TOKEN, hookToken: HOOK_TOKEN, index,
        sessionDisplayTitle, transcript: sessionRoutes.transcript, send, body, authed,
      });
      if (await hub._shareRoutes.handle(p, url, req, res)) return;
    }
    if (p.startsWith('/api/relay/')) {
      hub._relayRoutes ||= require('./routes-relay').createRelayRoutes({
        hub, send, body, authed,
        local: (r) => !isRelayReq(r) && require('./schedule-api-input').localAccess(r),
      });
      if (await hub._relayRoutes.handle(p, url, req, res)) return;
    }
    if (p.startsWith('/api/system/backup/')) {
      hub._backupRoutes ||= require('./routes-backup').createBackupRoutes({
        hub, baseDir: __dirname, send, body, authed,
        local: (r) => require('./schedule-api-input').localAccess(r),
      });
      if (await hub._backupRoutes.handle(p, url, req, res)) return;
    }
    if ((p.startsWith('/api/chains') || p.startsWith('/api/playbook/') || p.startsWith('/api/triggers/'))
      && await getAutomationRoutes().handle(p, url, req, res)) return;
    if (await sessionRoutes.handleSessionRoutes(p, url, req, res, body, send, authed)) return;
    if (await systemRoutes.handleSystemRoutes(p, url, req, res, body, send, authed)) return;
    return send(res, 404, { error: 'unknown api' });
  } catch (e) {
    if (e instanceof WorkspaceError) return send(res, e.status, workspaceFailure(e, req));
    return send(res, 500, { error: String(e.message || e) });
  }
}

const wss = new WebSocketServer({ noServer: true });
wss.on('error', (err) => logServerError('wss', err));
const wssHeartbeat = setInterval(() => {
  for (const client of wss.clients) {
    if (client.isAlive === false) { try { client.terminate(); } catch {} continue; }
    client.isAlive = false;
    try { client.ping(); } catch {}
  }
}, 25_000);
wssHeartbeat.unref?.();
server.on('upgrade', (req, sock, head) => {
  sock.on('error', () => {});
  let url;
  try { url=new URL(req.url, `http://${req.headers.host}`); }
  catch { return sock.destroy(); }
  if (url.pathname.startsWith('/local-proxy/')) {
    const lm = /^\/local-proxy\/(\d{4,5})\/([A-Za-z0-9-]+)(\/.*)?$/.exec(url.pathname);
    if (!lm) return sock.destroy();
    const port = Number(lm[1]);
    const tok = lm[2];
    const origin = req.headers.origin;
    const originOk = !origin || origin === `http://${req.headers.host}` || origin === `https://${req.headers.host}`;
    const tokOk = isRelayReq(req) ? tok === 'relay-session' : isGuest(req) ? tok === 'quick-session' : (tok === TOKEN && originOk);
    if (!tokOk || !Number.isInteger(port) || port < 1024 || port > 65535 || port === Number(hub.ptyPort)) {
      return sock.destroy();
    }
    const targetPath = `${lm[3] || '/'}${url.search}`;
    const upstream = net.connect(port, '127.0.0.1', () => {
      const hdrs = [];
      hdrs.push(`${req.method || 'GET'} ${targetPath} HTTP/1.1`);
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const k = req.rawHeaders[i];
        const v = req.rawHeaders[i + 1];
        const kl = k.toLowerCase();
        if (kl === 'host') hdrs.push(`Host: 127.0.0.1:${port}`);
        else if (kl === 'origin') continue;
        else hdrs.push(`${k}: ${v}`);
      }
      upstream.write(hdrs.join('\r\n') + '\r\n\r\n');
      if (head && head.length) upstream.write(head);
      upstream.pipe(sock);
      sock.pipe(upstream);
    });
    const destroyBoth = () => { try { upstream.destroy(); } catch {} try { sock.destroy(); } catch {} };
    upstream.on('error', destroyBoth);
    sock.on('error', destroyBoth);
    sock.on('close', () => { try { upstream.destroy(); } catch {} });
    upstream.on('close', () => { try { sock.destroy(); } catch {} });
    return;
  }
  if (hookTransport.handleUpgrade(wss, req, sock, head, url, authed)) return;
  if (url.pathname === '/ws/events' && (isGuest(req) || isRelayReq(req))) {
    return wss.handleUpgrade(req, sock, head, hubEvents.connectSocket);
  }
  if (scheduleTransport.handleUpgrade(req, sock, head, url, authed)) return;
  const t = hub.terms.get(url.searchParams.get('id') || '');
  if (url.pathname !== '/ws/term' || !authed(req, url) || !t) return sock.destroy();
  wss.handleUpgrade(req, sock, head, (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.readOnlyTermViewer = url.searchParams.get('preview') === '1' || (isRelayReq(req) && relayRole(req) === 'readonly');
    ws.hiddenTermViewer = url.searchParams.get('hidden') === '1';
    const relayHeartbeat = isRelayReq(req) && !ws.readOnlyTermViewer;
    let viewerExpiry;
    ws.on('error', () => t.clients.delete(ws));
    ws.on('close', () => { clearTimeout(viewerExpiry); t.clients.delete(ws); });
    t.clients.add(ws);
    if (!ws.hiddenTermViewer && !ws.readOnlyTermViewer) useTermScreen(t);
    ws.send(JSON.stringify({ type: 'resize', cols: t.cols, rows: t.rows, ...(relayHeartbeat && { relayHeartbeat }) }));
    const initLimit = ws.readOnlyTermViewer ? 24576 : 400000;
    let initBuf = t.buf || '';
    if (initBuf.length > initLimit) {
      initBuf = initBuf.slice(-initLimit);
      const nl = initBuf.indexOf('\n');
      if (nl >= 0 && nl < 512) initBuf = initBuf.slice(nl + 1);
    }
    ws.send(JSON.stringify({ type: 'data', data: initBuf }));
    if (t.exited !== null) ws.send(JSON.stringify({ type: 'exit', code: t.exited }));
    if (ws.readOnlyTermViewer) return;
    ws.on('message', (m) => {
      let msg; try { msg = JSON.parse(m); } catch { return; }
      if (!msg) return;
      if (msg.type === 'viewer' && typeof msg.visible === 'boolean') {
        ws.hiddenTermViewer = !msg.visible;
        if (msg.visible) useTermScreen(t);
        // A tunnel-level pong only proves the local relay proxy is alive.
        if (relayHeartbeat && msg.probe) {
          ws.send(JSON.stringify({ type: 'viewer-ack' }));
          if (viewerExpiry) viewerExpiry.refresh();
          else viewerExpiry = setTimeout(() => { ws.hiddenTermViewer = true; }, 30000).unref();
        }
      }
      if (ws.hiddenTermViewer) return;
      if (msg.type === 'input' && typeof msg.data === 'string' && msg.data) {
        const inputError = (err) => {
          if (err && !(err instanceof WorkspaceError)) logServerError('workspace-terminal-input', err);
          if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'input-error', ...(err instanceof WorkspaceError
            ? workspaceFailure(err, req) : { error: '터미널에 키 입력을 전달하지 못했습니다.' }) }));
        };
        hub.writeInteractiveTerm(t, msg.data).then(ok => { if (!ok) inputError(); }, inputError);
      }
      if (t.exited !== null) return;
      if (msg.type === 'resize' && msg.cols > 0 && msg.rows > 0 && hub.resizeTerm(t, msg.cols, msg.rows)) {
        for (const c of t.clients) if (c !== ws) c.send(JSON.stringify({ type: 'resize', cols: t.cols, rows: t.rows }));
      }
    });
  });
});

// ---------- VPN and private HTTPS ----------
const remoteFile=path.join(__dirname,'data','remote-'+PORT+'.json');
let prefs={vpn:CONFIG.remote==='off'?'off':'auto',port:PORT,https:PORT===DEFAULT_PORT?CONFIG.tailnetHubHttpsPort||0:0};
if(fs.existsSync(remoteFile)){
  try{Object.assign(prefs,JSON.parse(fs.readFileSync(remoteFile,'utf8')))}
  catch{prefs={vpn:'off',port:PORT,https:0};logServerError('remote',new Error('remote settings unreadable'))}
}
function saveRemote(patch){
  const next={...prefs,...patch};
  fs.writeFileSync(remoteFile+'.tmp',JSON.stringify(next),{mode:0o600});
  fs.renameSync(remoteFile+'.tmp',remoteFile);
  prefs=next;
}
const vpn=require('./vpn-listeners').listeners(server,{vpn:prefs.vpn,port:prefs.port},saveRemote);
function makeTailnet(){
  let pinnedOrigins=[];
  try { pinnedOrigins=JSON.parse(fs.readFileSync(path.join(__dirname,'data','relay-frame-origins.json'),'utf8')); }
  catch(error){ if(error.code!=='ENOENT')logServerError('relay-frame-origins',error); }
  return require('./tailnet-access').createTailnetAccess({hubPort:PORT,servePort:prefs.https,pinnedOrigins});
}
let tailnet=makeTailnet(),changingHttps=false;
hub.relayFrameOrigins = () => tailnet.relayFrameOrigins();
hub.accessSettings=async patch=>{
  if(patch){
    if(CONFIG.remote==='off'||PORT!==DEFAULT_PORT)throw Error('이 인스턴스에서는 원격 접속 변경이 제한됩니다.');
    if(patch.kind==='vpn')await vpn.update(patch);
    else if(patch.kind==='https'){
      if(changingHttps)throw Error('변경 중입니다.');
      changingHttps=true;
      try{
        await require('./private-https')(prefs.https,patch.port,PORT,https=>saveRemote({https}));
        tailnet=makeTailnet();
      }finally{changingHttps=false}
      await refreshTailnetAccess();
    }else throw Error('접속 방식을 확인하세요.');
  }
  const {urls,setupUrl}=tailnet.get();
  return {...vpn.state(),https:prefs.https,urls,setupUrl,local:PORT,locked:CONFIG.remote==='off'||PORT!==DEFAULT_PORT};
};
let tailnetGateway;
async function refreshTailnetAccess() {
  if (CONFIG.remote === 'off' || changingHttps) return;
  await tailnet.refresh();
  if (tailnet.get().gateway) await ensureRelayGateway();
}
async function ensureRelayGateway() {
  if (PORT !== DEFAULT_PORT || CONFIG.remote === 'off') return false;
  if (tailnetGateway) return tailnetGateway.listening;
  try {
    const { createTailscaleGateway } = require('../apps/ai-relay/background/ts-gateway');
    const proxy = createTailscaleGateway({ hubPort: PORT, log: message => console.error('[tailnet-gateway]', message) });
    tailnetGateway = proxy;
    proxy.once('error', error => {
      tailnetGateway = undefined;
      if (error.code !== 'EADDRINUSE') logServerError('tailnet-gateway', error);
    });
    await new Promise((resolve,reject)=>{
      proxy.once('error',reject);
      proxy.listen(7795,'127.0.0.1',()=>{proxy.off('error',reject);resolve()});
    });
    return proxy.listening;
  } catch (error) { logServerError('tailnet-gateway', error); }
}
hub.relayGateway = { ensure:ensureRelayGateway, active:()=>!!tailnetGateway?.listening };
hub.refreshTailnetAccess = refreshTailnetAccess;
function syncRemoteListeners(){
  if(CONFIG.remote!=='off')void vpn.update();
}
const remoteUrl=ip=>'http://'+(ip.includes(':')?'['+ip+']':ip)+':'+prefs.port+'/';
function remoteInfo() {
  const { dns, urls: privateHttps } = tailnet.get();
  const ips = vpn.state().ips;
  const ipv4 = ips.filter((ip) => !ip.includes(':')).map(remoteUrl);
  const ipv6 = ips.filter((ip) => ip.includes(':')).map(remoteUrl);
  const urls = [...new Set([...privateHttps, ...hub.plugins.collect('remoteUrls').flat(), ...ipv4, ...(dns && prefs.vpn==='auto' && ips.length ? [remoteUrl(dns)] : []), ...ipv6])];
  return { enabled: CONFIG.remote !== 'off' && !!urls.length, listening: ips, urls, tailscaleInstalled: fs.existsSync('C:\\Program Files\\Tailscale\\tailscale.exe') };
}
hub.remoteInfo = remoteInfo;

setInterval(() => {
  hub.saveTermsState();
  try { workspaceContexts.linkTerms(sessionRoutes.folderSessionLinks()); }
  catch (err) { logServerError('workspace-folder-link', err); }
}, 15000).unref?.();
setInterval(() => {
  const every = INSTANCE.operator ? Number((CONFIG.operator || {}).checkEveryMin ?? 180) : 0;
  const apiChat = operatorApiChat();
  if (apiChat) {
    if (every && Date.now() - apiChat.updatedAt >= every * 60e3) {
      try { checkApiOperator(apiChat); } catch (error) { logServerError('operator-api', error); }
    }
    return;
  }
  const t = operatorTerm();
  if (!every || !t || Date.now() - (t.lastCheckAt || t.meta?.spawnedAt || 0) < every * 60e3) return;
  let scr = ''; try { scr = hub.readTerm(t, 15).join('\n'); } catch { return; }
  if (/esc to interrupt|esc to cancel/i.test(scr)) return;
  t.lastCheckAt = Date.now();
  t.proc.write('[정기 점검] 운영 매뉴얼의 "정기 점검"을 해 주세요. 바뀐 것이 없으면 한 줄로만 답하세요.');
  setTimeout(() => t.proc.write('\r'), hub.SUBMIT_DELAY);
}, 60e3).unref();

hub.connectPtyHost().then(() => setTimeout(() => ensureOperator().catch(() => {}), 4000));
server.keepAliveTimeout = 65_000;
server.headersTimeout = 70_000;
server.on('error', (err) => logServerError('http-server', err));
server.on('clientError', (err, socket) => {
  if (err?.code === 'ECONNRESET' || !socket?.writable || socket.writableEnded) return;
  socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});
server.listen(PORT, HOST, () => {
  logServerLifecycle('startup', `port=${PORT} host=${HOST} build=${SERVER_BUILD_ID} node=${process.version}`);
  if (PORT === DEFAULT_PORT) {
    if (watchdogOn && process.platform === 'win32' && INSTANCE.recover) {
      try { stopSupervisor = require('./hub-supervisor')(PORT,logServerLifecycle); }
      catch (error) { logServerError('supervisor-start',error); }
    }
    if (!stopSupervisor && process.platform === 'win32') {
      require('./hub-restart-watch').observeExit(PORT,process.pid,detail=>logServerLifecycle('observer',detail))?.unref();
    }
    require('./hub-service-checks')(hub);
    try { dotsBridge.start(); } catch {}
    try {
      const fallbackRunner = createWorkerRunner(path.join(__dirname, 'data', 'schedule-workers'));
      scheduleEngine = createScheduleEngine({
        resolveTarget: require('./schedule-account')(hub,resolveScheduleTarget), onChange: event => {
          scheduleTransport.broadcast(event);
          if (event.runIds.length) hub.chbookMonitor?.schedule(scheduleEngine.snapshot(), event.runIds);
        },
        eventSource: require('./schedule-sources')(hub, () => lastServerIncident),
        runner: createScheduleTermRunner({
          getBaseUrl: () => `http://${HOST}:${PORT}`,
          getToken: () => TOKEN,
          hub,
          fallback: fallbackRunner,
        }),
        appRunner: require('./schedule-term-runner').withVerification(hub, {
          start: spec => appsMod.appScheduleRunner.start(spec),
          recover: (id, target) => appsMod.appScheduleRunner.recover(id, target),
          requestCancel: (id, target) => appsMod.appScheduleRunner.requestCancel(id, target),
        }),
        onError: cause => logServerError('schedules-engine', cause),
      });
      scheduleEngine.start();
    } catch (cause) {
      logServerError('schedules-engine', cause);
    }
    // Pre-warm AI usage & Google benefits caches in background so initial UI load is instant
    setTimeout(() => {
      hub.aiUsage?.(false).catch(() => {});
      const gb = hub.googleBenefits;
      if (gb) {
        const swapList = hub.agySwap?.getFast?.().accounts || [];
        const plansByEmail = Object.fromEntries(swapList.filter((a) => a.email && a.plan).map((a) => [a.email.toLowerCase(), a.plan]));
        const emails = [...swapList.map((a) => a.email), hub.agyQuota?.get?.()?.account].filter(Boolean);
        gb.refresh(emails, { force: false, plansByEmail }).catch(() => {});
      }
    }, 500).unref?.();
  }
  const u = `http://${HOST}:${PORT}/?t=${TOKEN}`;
  fs.writeFileSync(path.join(__dirname, 'url.txt'), u + '\n');
  console.log('Agent CLI Hub:', 'http://'+HOST+':'+PORT+'/');
  hub.plugins.start();
  if (INSTANCE.autopilot) {
    setTimeout(()=>hub.projectCandidates.resume().catch(err=>logServerError('candidate-recovery',err)),5000).unref();
    require('./project-autopilot').attachProjectEvents(hub);
    watchAutopilot();
    setInterval(watchAutopilot, 3500).unref?.();
    setInterval(() => hub.forgeWatch?.tick().catch(error => logServerError('review-watch', error)), 300_000).unref?.();
    setInterval(() => hub.projectCiWatch?.tick().catch(error => logServerError('project-ci-watch', error)), 300_000).unref?.();
  } else console.log('[instance] side instance on port', PORT, '— watchdog/operator/autopilot/recovery/GPU grants off (see instance.js)');
  if (watchdogOn) {
    const logHealthHeartbeat = () => {
      const mem = process.memoryUsage();
      const rssMB = Math.round(mem.rss / 1048576);
      const heapMB = Math.round(mem.heapUsed / 1048576);
      appendHealthLog(`[heartbeat] pid=${process.pid} up=${Math.round(process.uptime())}s rss=${rssMB}MB heap=${heapMB}MB terms=${hub.terms.size} ws=${wss.clients.size}`);
    };
    logHealthHeartbeat();
    setInterval(logHealthHeartbeat, 5 * 60_000).unref?.();
  }
});
syncRemoteListeners();
void refreshTailnetAccess();
setInterval(() => { syncRemoteListeners(); void refreshTailnetAccess(); }, 15000).unref?.();
