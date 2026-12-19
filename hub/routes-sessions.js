'use strict';
const codexQueuedPromptAdded = require('./codex-queued-prompt');

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const terminalResume = require('./project-terminal-resume');
const { execFile, execFileSync } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const { resolveTaskConfig, buildTaskHarnessPrompt } = require('./project-harness');
const projectImprovement = require('./project-improvement');
const { versionWorkspace } = require('./version-files');
const { requiredMcpMessage } = require('./vault-cli-ops');
const { AGY_ALTM_RE, agyQueuedPromptAdded, codexHistorySearchActive, dispatchImmediatePrompt, flushNewAgyQueue } = require('./immediate-send');
const { composerText, isPlaceholder, submitPrompt } = require('./prompt-submission');
const { prepareAgyPrompt, prepareProjectPrompt } = require('./project-prompt');
const { projectDeliveryResult, deliveryError } = require('./project-history');
const { createProjectReplyRoute } = require('./project-reply');
const { claudeCommandNote, claudeToolResultNote } = require('./searchindex');
const { spawnCli } = require('./project-plan');
const { listSubagents, readSubagentDetail } = require('./subagent-monitor');
const { parentSession, transcriptFile } = require('./subagent-files');
const { isGitWorkspace } = require('./non-git-turn-snapshot');
const { sessionStartupBlock, startupResponse, waitForTerminalInput, repairRestoredTerminalInput, dismissProjectHookMenu, dispatchTerminalPrompt, submissionBlockMessage, terminalConfirmationMessage, codexResumeFailure } = require('./term-manager');
const { hasAgyCliConversation } = require('./agy-session');
const { collectSessionTraces } = require('./session-traces');
const { editOverlaps } = require('./session-edit-overlaps');
const { readTurnTokens } = require('./codex-token-ledger');
const { createWorkspaceSessions } = require('./workspace-sessions');
const { nativeFolderKey } = require('./workspace-execution');
const { unsupported } = require('./workspace-launch');
const { WorkspaceError } = require('./workspace-paths');
const { createFolderListSummaries, local, workspaceFailure } = require('./routes-workspace-folders');
const { discoverSlashCommands } = require('./slash-discovery');
const { systemShell } = require('./system-shells');
const { windowParentOf } = require('./window-parent');
const { canCloseDormantTerm } = require('./dormant-term-cleanup');
const { hibernateTerm, hasNativeRecord } = require('./term-hibernation');
const { useTermScreen } = require('./term-screen-cache');
const { MISSING_SOURCE, MISSING_SOURCE_MESSAGE, codexResumeSessionId, missingCodexSource } = require('./codex-resume');
const { createQueuedChat } = require('./queued-chat');
const { writeSessionReferenceFile, readSessionReferenceFile } = require('./conversation-branches');
const { isCodexGoalCommand, codexGoalContext } = require('./codex-goal');
const { validId: validStructuredId } = require('./structured-chat');
const { validId: validGeminiId } = require('./gemini-chat');
const { chatHandoffMessages, apiReviewTargets, runApiReview } = require('./api-chat-handoff');
const { localDirectTarget, runLocalDirect } = require('./structured-local-direct');
const { uuid: validNativeRecordId } = require('./delete-cli-record');

function autoConfirmBranchStartupPrompts(hub, term, maxMs = 18000, { trustHooks = true } = {}) {
  if (term._startupConfirmation) return term._startupConfirmation;
  term._startupConfirmation = confirmStartupPrompts(hub, term, maxMs, trustHooks).finally(() => {
    delete term._startupConfirmation;
  });
  return term._startupConfirmation;
}

async function confirmStartupPrompts(hub, term, maxMs, trustHooks) {
  const initialInputSeq = term._interactiveInputSeq;
  try {
    const spawned = term.spawnResult ? await term.spawnResult : null;
    if (spawned?.error || term.exited !== null) return;
  } catch {
    return;
  }
  const startedAt = Date.now();
  const deadline = startedAt + maxMs;
  const read = () => {
    const raw = (hub.readTermForInput || hub.readTerm)(term, Math.max(40, term.rows || 0)).join('\n');
    return hub.stripAnsi?.(raw) || raw;
  };
  const current = () => term.exited === null && hub.terms.get(term.id) === term && term._interactiveInputSeq === initialInputSeq;
  let lastMenu = '', writes = 0;
  while (Date.now() < deadline && current()) {
    const scr = read();
    const block = sessionStartupBlock(scr);
    if (!block) {
      if (hub.inputReady?.(term) && (writes || Date.now() - startedAt >= 1500)) return;
    } else if (block !== 'hooks-running') {
      const data = startupResponse(scr, block, trustHooks);
      if (!data || writes >= 8) return;
      const menu = block + scr.trimEnd().split('\n').slice(-12).join('\n');
      if (menu !== lastMenu) {
        const result = await term.proc.write(data, () => current() && read() === scr);
        if (result?.cancelled) continue;
        if (!result?.ok) throw result?.guardError || new Error(result?.error || 'CLI 초기 설정 입력을 전달하지 못했습니다.');
        lastMenu = menu;
        writes++;
        await hub.sleep(550);
        continue;
      }
    }
    await hub.sleep(350);
  }
}

async function waitForProjectStartup(hub, t) {
  const inputSeq = t._interactiveInputSeq;
  await t._startupConfirmation;
  const read = () => {
    const raw = (hub.readTermForInput || hub.readTerm)(t, Math.max(40, t.rows || 0)).join('\n');
    return hub.stripAnsi?.(raw) || raw;
  };
  let handled = false, manual = false;
  const ready = async () => {
    if (t.exited !== null || hub.terms.get(t.id) !== t) return true;
    const screen = read();
    const block = sessionStartupBlock(screen);
    const trustHooks = t.meta?.trustStartupHooks === true;
    if (block && !handled && inputSeq === t._interactiveInputSeq && hub.confirmTerminalStartup
        && startupResponse(screen, block, trustHooks)) {
      handled = true;
      await hub.confirmTerminalStartup(t, { trustHooks });
      return false;
    }
    if (block === 'hooks-menu') {
      if (inputSeq !== t._interactiveInputSeq) return false;
      await dismissProjectHookMenu(hub, t, screen);
      return false;
    }
    if (terminalConfirmationMessage(block)) return !manual;
    return block === 'term-dumb' || (!block && hub.inputReady(t));
  };
  let ok = await hub.waitFor(ready, 45000, 600);
  if (t.exited === null && hub.terms.get(t.id) === t && terminalConfirmationMessage(sessionStartupBlock(read()))) {
    manual = true;
    ok = await hub.waitFor(ready, 300000, 600);
  }
  if (hub.terms.get(t.id) !== t) return false;
  const message = submissionBlockMessage(read());
  if (message) throw new Error(message);
  if (!ok || t.exited !== null) throw new Error('CLI가 작업 입력을 받을 준비가 되지 않았습니다.');
  return true;
}

const OV_TTL = 2500;
const projectAccountKey = id => id === 'default' ? '' : (id || '');
const isNativeSlash = b => b.nativeSlash === true && typeof b.text === 'string'
  && /^\/[\p{L}\p{N}_.:-]+(?: +[^\r\n\t]*)?$/u.test(b.text);

/** Create transcript, overview, search, console/terminal interaction, and launch routes. */
function createSessionRoutes(hub, workspaceContexts, logError) {
  const {
    baseDir, port, config, buildId, claudeDir, index, projects, accountPrefs, conversationBranches, termEvents,
    sessionDisplayTitle, branchBackupDir, forkClaudeJsonlAt, forkCodexJsonlAt, inferCodexHomeFromFile, editClaudeJsonlAt, editCodexJsonlAt,
    writeBranchContextFile, validSessionId, cleanModelEffort, cliModelEffortArgs, fingerprint,
    PTY_KEYS, stripAnsi,
  } = hub;

  const transcriptIndex = new Map();
  const startingTasks = new Set();
  let agyLaunch = Promise.resolve();
  const terminalTrace = require('./terminal-delivery-trace').createTerminalDeliveryTrace();
  const receiveOnce = require('./terminal-receipts').terminalReceipts(baseDir);
  const launchOnce = require('./terminal-launch')(hub);
  function discardUnusedProjectTerm(t) {
    if (!t?.meta?.projectAutoClose || t.exited !== null || t.clients?.size || Date.now() - (t.lastHttpViewerAt || 0) < 1500 || t.meta.projectSubmitted
      || t.lastInputAt !== t.meta.spawnedAt || t._interactiveInputSeq || t._promptSubmission || t._projectDispatchPending
      || t._projectDispatchedAt || t._projectBusySeen) return false;
    const agent = hub.agentOf?.(t) || (hub.isCodexTerm?.(t) ? 'codex' : '');
    const status = { codex: hub.codexStatus, claude: hub.claudeStatus, agy: hub.agyStatus }[agent];
    const sid = hub.termSessionId?.(t);
    if (status?.(t) !== 'idle' || (sid && (agent !== 'claude' || hub.index?.get?.(sid)?.msgs?.length))) return false;
    const rows = Math.max(40, t.rows || 0);
    const raw = (hub.readTermForInput || hub.readTerm)(t, rows).join('\n');
    const screen = stripAnsi?.(raw) || raw;
    if (sessionStartupBlock(screen)) return false;
    const draft = composerText(screen, agent === 'codex' ? hub.termCursorLine?.(t, rows) : undefined);
    if (draft == null || (draft && !isPlaceholder(draft) && draft !== t._pendingPromptDraft?.draft)) return false;
    hub.forgetTerm(t);
    overviewStale();
    return true;
  }
  let ovSnap = null, ovAt = 0, ovBuilding = null;
  const recentCache = new Map();
  let recentRevision = 0;
  let diskLow = null;

  const overviewStale = () => { ovAt = 0; recentRevision++; recentCache.clear(); };
  const queuedChat = createQueuedChat(hub, overviewStale, async (term, prompt, item) => {
    const followup = item.projectFollowup;
    if (followup) {
      if (projects.hasUnconfirmedSubChat?.(followup.projectId, followup.taskId)) {
        throw new Error('이 카드의 미확인 실행이 끝났는지 확인한 뒤 계속하세요.');
      }
      const project = projects.list().find(row => row.id === followup.projectId);
      const task = project?.tasks.find(row => row.id === followup.taskId);
      const { projectTask } = term.meta;
      const workspace = task && versionWorkspace(project, task.version);
      const cwd = (workspace === project?.cwd && task?.worktreePath) || workspace;
      if (projectTask?.projectId !== followup.projectId || projectTask.taskId !== followup.taskId
        || task?.lastRun?.termId !== term.id || task.stage !== 'doing' || task.reviewPaused || (task.version || '') !== followup.version
        || hub.agentOf(term) !== followup.agent || projectAccountKey(term.account?.id) !== followup.account
        || (followup.sessionId && hub.termSessionId?.(term) !== followup.sessionId)
        || (followup.scope && terminalResume.scope(task) !== followup.scope)
        || !cwd || !term.cwd || path.relative(followup.cwd, cwd) || path.relative(followup.cwd, term.cwd)) {
        throw new Error('원래 작업 또는 CLI 세션이 바뀌었습니다. 작업 카드를 확인하세요.');
      }
      const handoff = task.handoff;
      if ((project.autopilot || task.leaderTurnId) && handoff?.termId === term.id && handoff.history.at(-1)?.phase === 'confirmed') {
        const previous = projectDeliveryResult(hub, term);
        if (!previous || !projects.advanceHandoff(projectTask, term.id, previous.at, 'received')) {
          throw new Error('앞선 프로젝트 요청의 결과부터 확인하세요.');
        }
      }
    }
    if (!followup?.cardReply) await savePromptCheckpoint(term, prompt);
  }, async (term, prompt, { projectFollowup }, at) => {
    const projectDelivery = { at, digest: fingerprint(prompt) };
    const saved = await hub.ptyPost(term.id, '/meta', { id: term.id, meta: { projectDelivery } });
    if (!saved?.ok) throw new Error('전송은 확인했지만 요청 기록을 저장하지 못했습니다.');
    term.meta.projectDelivery = projectDelivery;
    term._projectDispatchedAt = at;
    term._projectBusySeen = true;
    term._idleStreak = 0;
    const project = projects.list().find(row => row.id === projectFollowup.projectId);
    const task = project?.tasks.find(row => row.id === projectFollowup.taskId);
    if (task?.lastRun?.termId === term.id && task.stage === 'doing') {
      const resumed = task.reviewStatus === 'awaiting-input' ? { ...project, tasks: project.tasks.map(t =>
        t.id === task.id ? { ...t, reviewStatus: '', reviewNote: '' } : t) } : project;
      projects.save(resumed, { taskRun: { taskId: task.id, run: { ...task.lastRun, startedAt: at } } });
      projects.markExecution?.(projectFollowup, term.id, 'writing', at);
    }
  });
  const projectReply = createProjectReplyRoute(hub, queuedChat, projectAccountKey);
  async function savePromptCheckpoint(term, text) {
    if (!term.cwd) return;
    if (isGitWorkspace(term.cwd)) {
      hub.gitCheckpoints?.createCheckpoint(term.cwd, {
        label: text.trim().replace(/\s+/g, ' ').slice(0, 80),
        source: 'turn',
        termId: term.id,
        dedupe: true,
      }).catch(() => {});
    } else {
      try { await hub.snapshotCodeTurn?.(term.cwd); }
      catch (failure) { console.warn('Hub workspace snapshot failed:', failure.code || failure.name); }
    }
  }

  function checkDisk() {
    try {
      const f = fs.statfsSync('C:/'); const free = f.bavail * f.bsize;
      const low = free < (config.diskWarnGB || 3) * 2 ** 30;
      if (low && !diskLow) console.error(`[disk] C: low: ${(free / 2 ** 30).toFixed(2)} GB free`);
      diskLow = low ? { drive: 'C:', freeGB: Math.round(free / 2 ** 30 * 100) / 100 } : null;
    } catch {}
  }
  checkDisk(); setInterval(checkDisk, 60_000).unref?.();

  // ~/.claude/sessions/<pid>.json outlives its process when claude is killed. Windows reuses pids, so "the pid
  // exists" is not enough: a stale record whose pid now belongs to chrome.exe made a session look live and
  // blocked resuming it. The process name must also be one that runs Claude Code (cached process table,
  // refreshed in the background every few seconds; while it is not known yet the pid check alone decides).
  const CLAUDE_PROC = /^(claude|node|bun)(\.exe)?$/i;
  let procNames = null, procNamesAt = 0, procNamesBusy = false;
  function refreshProcNames() {
    if (procNamesBusy || Date.now() - procNamesAt < 5000 || typeof hub.procTable !== 'function') return;
    procNamesBusy = true;
    Promise.resolve().then(() => hub.procTable()).then((tbl) => { if (tbl) { procNames = tbl; procNamesAt = Date.now(); } })
      .catch(() => {}).finally(() => { procNamesBusy = false; });
  }
  // startedAt: when the session record says the process started. An exited claude whose handle the hub's pty still
  // holds answers process.kill(pid, 0) on Windows but is missing from the process table; a pid absent from a table
  // taken well after that start is therefore dead (12-01: exited t:10 blocked `ccd new --resume` as "already running").
  function isClaudePid(pid, startedAt) {
    refreshProcNames();
    const p = procNames && procNames.get(Number(pid));
    if (!p) {
      const t = Number(startedAt) || Date.parse(startedAt) || 0;
      if (procNames && t && procNamesAt - t > 30_000) return false;
      return true; // unknown (table not loaded yet, or pid newer than the table): trust pidAlive
    }
    return CLAUDE_PROC.test(String(p.name || ''));
  }
  // reused for a second: one overview / research listing used to read every session file several times
  let liveCache = null, liveCacheAt = 0;
  function liveSessions() {
    if (liveCache && Date.now() - liveCacheAt < 1000) return liveCache.slice();
    liveCache = liveSessionsNow(); liveCacheAt = Date.now();
    return liveCache.slice();
  }
  function isAppOnlyTerm(t) {
    return t.meta?.appId && !t.meta?.args?.some(arg => ['resume','--resume','--conversation'].includes(arg));
  }
  function isOpenClawManagedSession(cwd) {
    const c = String(cwd || '').trim();
    if (!c) return false;
    if (/[\\/]ccd-openclaw(?:[\\/]|$)/i.test(c)) return true;
    try {
      const apps = hub.appsMod?.()?.list?.() || [];
      const oc = apps.find((a) => a && a.id === 'openclaw');
      const customDir = String(oc?.env?.OPENCLAW_DATA_DIR || '').trim();
      if (customDir && c.toLowerCase().startsWith(path.resolve(customDir).toLowerCase())) return true;
    } catch {}
    return false;
  }
  function liveSessionsNow() {
    const dir = path.join(claudeDir, 'sessions');
    const out = [];
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      if (!/^\d+\.json$/.test(f)) continue;
      try {
        const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        if (!hub.pidAlive(s.pid) || !isClaudePid(s.pid, s.startedAt)) continue;
        if (isOpenClawManagedSession(s.cwd)) continue;
        out.push({ pid: s.pid, sessionId: s.sessionId, cwd: s.cwd, name: s.name, status: s.status, kind: s.kind, entrypoint: s.entrypoint || null, startedAt: s.startedAt, updatedAt: s.statusUpdatedAt || s.updatedAt, version: s.version });
      } catch {}
    }
    return out;
  }

  function findTranscript(sessionId) {
    const hit = transcriptIndex.get(sessionId);
    if (hit && fs.existsSync(hit)) return hit;
    const root = path.join(claudeDir, 'projects');
    for (const d of fs.existsSync(root) ? fs.readdirSync(root) : []) {
      const p = path.join(root, d, sessionId + '.jsonl');
      if (fs.existsSync(p)) { transcriptIndex.set(sessionId, p); return p; }
    }
    return null;
  }

  function readTail(file, bytes) {
    const st = fs.statSync(file);
    const start = Math.max(0, st.size - bytes);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(st.size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    fs.closeSync(fd);
    let s = buf.toString('utf8');
    if (start > 0) s = s.slice(s.indexOf('\n') + 1);
    return s;
  }

  function firstLines(file, bytes) {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    fs.closeSync(fd);
    return buf.subarray(0, n).toString('utf8').split('\n').slice(0, -1);
  }

  function textOf(content) {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content.map((c) => {
      if (c.type === 'text') return c.text;
      if (c.type === 'tool_use') {
        const inp = c.input || {};
        const hint = inp.command || inp.file_path || inp.pattern || inp.description || inp.url || '';
        return `⚙ ${c.name}${hint ? ': ' + String(hint).slice(0, 160) : ''}`;
      }
      return null;
    }).filter(Boolean).join('\n');
  }

  function transcript(sessionId, maxMsgs = 80) {
    const file = findTranscript(sessionId);
    if (!file) return { messages: [], error: 'transcript not found' };
    const msgs = [];
    const smart = require('./chat-progress-transcript').progressTranscript({});
    let title = null;
    for (const line of readTail(file, 1_500_000).split('\n')) {
      if (!line) continue;
      let e; try { e = JSON.parse(line); } catch { continue; }
      if (e.type === 'custom-title' || e.type === 'summary') title = e.customTitle || e.summary || title;
      if (e.type !== 'user' && e.type !== 'assistant') continue;
      if (e.isMeta || e.isSidechain) continue;
      const ans = claudeToolResultNote(e);
      if (ans) { msgs.push({ role: 'user', text: ans, ts: e.timestamp }); continue; }
      const raw = textOf(e.message?.content);
      const text = e.type === 'user' ? smart.user(raw) : smart.assistant(raw);
      if (!text.trim()) continue;
      if (/^<(command|local-command|system-reminder)/.test(text.trim())) {
        const cmdNote = claudeCommandNote(text);
        if (cmdNote) msgs.push({ role: 'assistant', text: cmdNote, ts: e.timestamp });
        continue;
      }
      msgs.push({ role: e.type, text: text.slice(0, 24000), ts: e.timestamp,
        ...(e.type === 'user' && text.length >= 24000 && { promptDigest: fingerprint(text) }) });
    }
    const mergedMsgs = termEvents ? termEvents.mergeIntoMessages(msgs, sessionId) : msgs;
    const sliced = mergedMsgs.slice(-maxMsgs);
    const base = Math.max(0, mergedMsgs.length - sliced.length);
    const edits = conversationBranches.getMsgEdits(sessionId);
    const patched = sliced.map((m, i) => {
      const ov = edits[String(base + i)];
      return ov ? { ...m, text: String(ov.text || '').slice(0, 24000), edited: true } : m;
    });
    return {
      file, title: sessionDisplayTitle(sessionId, { title }), messages: patched, total: mergedMsgs.length, base, size: fs.statSync(file).size,
      rev: conversationBranches.rev() + (termEvents ? termEvents.rev() : 0), lineage: conversationBranches.lineageFor(sessionId, (id) => sessionDisplayTitle(id, index.get(id))),
      capabilities: { canNativeFork: true, canRewindEdit: true, canEditSource: true },
    };
  }

  // Bulk automation folders (headless `claude -p` workers such as llm3d-work-slot0..5 hold thousands of
  // transcripts) are skipped: stat-ing every file there took 0.2-1.7 s each on 11-18 and froze the server
  // for minutes (event loop blocked in statSync). Their sessions are not interactive anyway.
  const BULK_TRANSCRIPT_DIR = /-work-slot\d+$/i;
  function recentSessions(limit = 40) {
    const root = path.join(claudeDir, 'projects');
    const files = [];
    for (const d of fs.existsSync(root) ? fs.readdirSync(root) : []) {
      if (BULK_TRANSCRIPT_DIR.test(d)) continue;
      const dir = path.join(root, d);
      let ents; try { ents = fs.readdirSync(dir); } catch { continue; }
      for (const f of ents) {
        if (!f.endsWith('.jsonl')) continue;
        const p = path.join(dir, f);
        try { files.push({ p, mtime: fs.statSync(p).mtimeMs, sessionId: f.slice(0, -6) }); } catch {}
      }
    }
    files.sort((a, b) => b.mtime - a.mtime);
    return files.slice(0, limit).map(({ p, mtime, sessionId }) => {
      transcriptIndex.set(sessionId, p);
      let cwd = null, firstPrompt = null, title = null, custom = false;
      try {
        for (const line of firstLines(p, 200_000)) {
          let e; try { e = JSON.parse(line); } catch { continue; }
          cwd = cwd || e.cwd;
          if (e.type === 'custom-title') { title = e.customTitle; custom = true; }
          else if (e.type === 'ai-title' && e.aiTitle && !custom) title = e.aiTitle;
          if (!firstPrompt && e.type === 'user' && !e.isMeta) {
            const t = textOf(e.message?.content);
            if (t && !/^<(command|local-command|system-reminder)/.test(t.trim())) firstPrompt = t.slice(0, 140);
          }
        }
        if (!custom) for (const line of readTail(p, 60_000).split('\n')) {
          if (line.includes('"custom-title"') || line.includes('"summary"')) {
            try { const e = JSON.parse(line); if (e.customTitle) custom = true; title = e.customTitle || e.summary || title; } catch {}
          } else if (!custom && line.includes('"ai-title"')) {
            // Claude Code names sessions itself ("ai-title"); a /rename (custom-title) always wins
            try { const e = JSON.parse(line); if (e.type === 'ai-title' && e.aiTitle) title = e.aiTitle; } catch {}
          }
        }
      } catch {}
      return { sessionId, cwd, title, firstPrompt, mtime };
    });
  }

  function transcriptFromIndex(sessionId, at, limit = 120) {
    const d = index.get(sessionId);
    if (!d) return null;
    conversationBranches.resolveLinks(hub.terms, hub.termSessionId);
    if (termEvents) {
      for (const t of hub.terms.values()) {
        const sid = hub.termSessionId(t);
        if (sid) termEvents.bindSession(t.id, sid);
      }
    }
    const allMsgs = termEvents ? termEvents.mergeIntoMessages(d.msgs, sessionId) : d.msgs;
    const n = allMsgs.length;
    const safeLimit = Math.max(40, Math.min(2000, Number(limit) || 120));
    const start = at >= 0 ? Math.max(0, at - 40) : Math.max(0, n - safeLimit);
    const end = at >= 0 ? Math.min(n, at + 40) : n;
    const edits = conversationBranches.getMsgEdits(sessionId);
    const ag = d.agent || 'claude';
    return {
      title: sessionDisplayTitle(sessionId, d), agent: ag, cwd: d.cwd, size: d.offset, rev: conversationBranches.rev() + (termEvents ? termEvents.rev() : 0), total: n, base: start,
      verificationRuns: hub.verificationRuns?.list(sessionId).filter(run => run.at >= start && run.at < end),
      messages: allMsgs.slice(start, end).map((m, idx) => {
        const ov = edits[String(start + idx)];
        const { workResult, ...message } = m;
        const result = workResult ? { ...workResult,
          files: workResult.files.map(({ path, refs }) => ({ path, hasDiff: refs.some(ref => ref.diff) })) } : undefined;
        return ov ? { ...message, workResult: result, text: String(ov.text || '').slice(0, 24000), edited: true }
          : { ...message, workResult: result, text: m.text.slice(0, 24000) };
      }),
      lineage: conversationBranches.lineageFor(sessionId, (id) => sessionDisplayTitle(id, index.get(id))),
      capabilities: { canNativeFork: ag === 'claude' || ag === 'codex', canRewindEdit: ag === 'claude', canEditSource: ag === 'claude' || ag === 'codex' },
    };
  }

  async function searchScreens(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = await hub.helperCall({ op: 'list' });
    const out = [];
    for (const c of (list.consoles || []).filter((c) => c.visible)) {
      const r = await hub.helperCall({ op: 'read', pid: c.id, lines: 2000 });
      if (!r.ok) continue;
      const hits = [];
      r.lines.forEach((l, i) => { const low = l.toLowerCase(); if (words.some((w) => low.includes(w))) hits.push({ line: i, text: l.trim().slice(0, 240) }); });
      const all = r.lines.join('\n').toLowerCase();
      if (hits.length && words.every((w) => all.includes(w))) out.push({ id: c.id, title: c.title, total: hits.length, hits: hits.slice(-6) });
    }
    return out;
  }

  let probeCache = null;
  let probeAt = 0;
  let probeInFlight = null;
  const refreshSystemProbes = () => {
    if (!probeInFlight) {
      const usage=hub.checkUsageServer();
      // A slow dashboard must not hold the first session list open.
      if(hub.usageHealth) void usage.catch(()=>{});
      probeInFlight = Promise.all([hub.helperCall({ op: 'list' }), hub.usageHealth ? hub.usageHealth().ok : usage])
        .then((res) => { probeCache = res; probeAt = Date.now(); return res; })
        .finally(() => { probeInFlight = null; });
    }
    return probeInFlight;
  };
  async function buildOverview() {
    if (!probeCache) await refreshSystemProbes();
    else if (Date.now() - probeAt > 2500) refreshSystemProbes().catch(() => {});
    const [cons, usageOk] = probeCache;
    const needAgyPid = [...hub.terms.values()].filter((t) => hub.isAgyTerm(t) && !t.pid && t.exited === null && (!t._pidTryAt || Date.now() - t._pidTryAt > 10_000));
    if (needAgyPid.length && !hub.isMatchBusy()) {
      const now = Date.now();
      for (const t of needAgyPid) t._pidTryAt = now;
      hub.setMatchBusy(true);
      await hub.matchTermPids(cons.consoles || []).catch(() => {}).finally(() => hub.setMatchBusy(false));
    }
    const live = liveSessions();
    await Promise.all(live.map(async (s) => {
      const d = index.get(s.sessionId);
      if (d) { await index.updateFile(d.file); if (d.limit) s.limit = d.limit; }
    }));
    const byPid = new Map(live.map((s) => [s.pid, s]));
    if (!hub.isMatchBusy()) { hub.setMatchBusy(true); hub.matchTermPids(cons.consoles || []).catch(() => {}).finally(() => hub.setMatchBusy(false)); }
    hub.setConsoleTitleCache(new Map((cons.consoles || []).filter((c) => c.visible && !/^[A-Za-z]:[\\/]/.test(c.title)).flatMap((c) => c.pids.map((p) => [p, c.title]))));
    const consoles = (cons.consoles || []).map((c) => ({
      ...c, claude: c.pids.map((x) => byPid.get(x)).filter(Boolean).map((s) => s.sessionId),
      managed: [...hub.terms.values()].some((t) => c.pids.includes(t.pid)),
      lastInputAt: Math.max(...c.pids.map((x) => hub.consoleInputAt.get(x) || 0), 0),
    }));
    const directBusySessions = new Set();
    const directBusyTerms = new Set();
    const directResults = new Map();
    if (hub._sidechatJobs) {
      for (const j of hub._sidechatJobs.values()) {
        if (j?.status !== 'running') {
          for (const key of directKeys(j?.sessionId, j?.termId)) {
            if ((directResults.get(key)?.startedAt || 0) <= j?.startedAt) directResults.set(key,j);
          }
          continue;
        }
        if (j.sessionId) directBusySessions.add(String(j.sessionId));
        if (j.termId) directBusyTerms.add(String(j.termId));
      }
    }
    conversationBranches.resolveLinks(hub.terms, hub.termSessionId);
    const sessionGroups = hub.loadSessionGroups?.() || { version: 1, groups: [], assignments: {} };
    let sessionGroupsChanged = false;
    const termsOut = [...hub.terms.values()].map((t) => {
      const info = hub.termInfo(t);
      if (isAppOnlyTerm(t)) info.appSession = true;
      const c = t.pid && consoles.find((x) => x.pids.includes(t.pid));
      const s = info.claude && (info.sessionId ? live.find((x) => x.sessionId === info.sessionId)
        : live.find((x) => x.pid === t.pid) || (c && live.find((x) => c.pids.includes(x.pid))));
      if (t.meta.projectTask) {
        info.sessionId = hub.projectRecord(t);
      } else if (s) {
        const d = index.get(s.sessionId);
        info.sessionId = s.sessionId;
        info.sessionName = sessionDisplayTitle(s.sessionId, d) || d?.firstPrompt?.split('\n')[0].slice(0, 80) || null;
      } else {
        const d = info.agy ? index.get(info.sessionId) : hub.termDocOf(t);
        if (d) {
          info.sessionId = d.id;
          info.sessionName = sessionDisplayTitle(d.id, d) || d.firstPrompt?.split('\n')[0].slice(0, 80) || null;
        } else if (info.codex) {
          const cid = hub.codexSessionOf(t);
          if (cid) info.sessionId = cid;
        }
      }
      require('./term-interruption').observeInterrupt(t,info);
      hub.chatProgress?.observe(t,info);
      if (info.sessionId && t.meta?.customTitle && !conversationBranches.hasTitleSetting(info.sessionId)) {
        conversationBranches.setTitle(info.sessionId, t.meta.customTitle);
      }
      if (info.sessionId && conversationBranches.hasTitleSetting(info.sessionId)) {
        const custom = conversationBranches.getTitle(info.sessionId);
        if (custom) info.sessionName = custom;
        info.customTitle = custom || '';
      }
      const br = conversationBranches.branchMetaFor({ sessionId: info.sessionId || null, termId: t.id, lookupTitleFn: (id) => sessionDisplayTitle(id, index.get(id)) });
      if (br) {
        info.branch = br;
        const groupId = sessionGroups.assignments[`term:${t.id}`];
        const sidKey = `sid:${info.sessionId}`;
        if (groupId && info.sessionId && info.sessionId !== br.parentSessionId && !sessionGroups.assignments[sidKey]) {
          sessionGroups.assignments[sidKey] = groupId;
          sessionGroupsChanged = true;
        }
      }
      if ((info.id != null && directBusyTerms.has(String(info.id))) || (info.sessionId && directBusySessions.has(String(info.sessionId)))) {
        info.directBusy = true;
      } else if (directResults.size) {
        const last = directKeys(info.sessionId,info.id).map(k=>directResults.get(k)).filter(Boolean)
          .sort((a,b)=>b.startedAt - a.startedAt)[0];
        require('./term-interruption').directOutcome(info,last);
      }
      return info;
    });
    if (sessionGroupsChanged) hub.saveSessionGroups(sessionGroups);
    const owners = projects.sessionOwners();
    projects.remember(termsOut.flatMap((t) => {
      const owner = t.projectTask || owners.get(t.branch?.parentSessionId);
      return owner && t.sessionId ? [{ ...owner, sessionId: t.sessionId, agent: t.agent, accountId: t.account?.id, tokens: index.get(t.sessionId)?.tokens }] : [];
    }));
    const ptyHostPid = hub.getPtyHostPid();
    const services = {
      hub: { ok: true, port, pid: process.pid, ...(hub.uiIssue && { uiIssue: hub.uiIssue }),
        ...(hub.recovery && {recovery:hub.recovery.view(), lastError:hub.lastError?.()}) },
      ptyHost: { ok: !!ptyHostPid && hub.pidAlive(ptyHostPid), pid: ptyHostPid || null },
      usage: { ok: usageOk, ...hub.usageHealth?.(), url: hub.USAGE_URL, hasLocalServer: hub.localUsage && fs.existsSync(path.join(hub.USAGE_DIR, 'server.js')) },
      agyQuota: hub.agyEnabled === false ? { ok: false, disabled: true } : { ok: !!hub.agyQuota.get(), refreshing: hub.agyQuota.getFast().refreshing, account: hub.agyQuota.get()?.account || null },
      helper: { ok: !hub.getHelperMissing(), error: hub.getHelperMissing() || null },
      ...(hub.verificationRuns?.warning && { verification: { ok: false, warning: hub.verificationRuns.warning } }),
    };
    const hidden = projects.hidden();
    const projectList = projects.list();
    const projectRevisions = Object.fromEntries(projectList.map((p) => [p.id, p.revision]));
    const attention = [
      ...(hub.structuredChat?.list?.('codex') || [])
        .filter(chat => chat.pendingQuestionId && !hidden.has(chat.id))
        .map(chat => ({ kind: 'structured', id: chat.id, event: chat.pendingQuestionId,
          title: chat.title || 'Codex', reason: '답변할 질문' })),
      ...projectList.flatMap(p => (p.tasks || []).filter(t => (t.stage === 'review' && !['reviewing', 'retry-queued'].includes(t.reviewStatus))
        || t.reviewStatus === 'merge-blocked' || t.reviewStatus === 'awaiting-input')
        .map(t => ({ kind: 'projects', id: p.id, task: t.id, version: t.version, title: t.title,
          reason: t.reviewStatus === 'merge-blocked' ? '병합 확인 필요' : t.reviewStatus === 'awaiting-input' ? '프로젝트 답변 대기' : '프로젝트 검토 대기' }))),
      ...(hub.scheduleAttention?.() || []),
      ...(hub.chbookActivity?.attention() || []),
      ...(hub.verificationRuns?.attention() || []).flatMap(run => {
        if (run.kind === 'behavior') {
          const task = projectList.find(p => p.id === run.project)?.tasks.find(t => t.id === run.task);
          return task ? [{ kind: 'projects', id: run.project, task: run.task, version: task.version,
            event: run.id, title: run.criteria.behavior, reason: '사용자 동작 검증 실패' }] : [];
        }
        return hidden.has(run.sid) ? [] : [{ kind: 'recent', id: run.sid, at: run.at, event: run.id,
          title: path.basename(run.path), reason: '산출물 검증 실패' }];
      }),
    ].slice(0, 60);
    const pluginState = hub.plugins?.overview() || {};
    const directBusy = { sessions: [...directBusySessions], terms: [...directBusyTerms] };
    const apiProviders = [hub.structuredChat, hub.geminiChat];
    const runningApi = apiProviders.flatMap(provider => provider?.activeChats?.() || []);
    const runningIds = new Set(runningApi.map(chat => chat.id));
    const since = Date.now() - 2 * 60 * 60_000;
    const recentApi = apiProviders.flatMap(provider => provider?.completedChats?.(since) || [])
      .filter(chat => !runningIds.has(chat.id)).sort((a, b) => b.updatedAt - a.updatedAt);
    const activeApiChats = [...runningApi, ...recentApi].filter(chat => !hidden.has(chat.id))
      .map(chat => ({ sessionId: chat.id, title: chat.title, cwd: chat.cwd,
        ...(chat.internalSession && { internalSession:true }),
        agent: chat.agent, accountId: chat.agent === 'gemini' ? chat.model : chat.account,
        mtime: chat.updatedAt, status: chat.status }));
    const structuredStates = Object.fromEntries(runningApi.filter(chat => !hidden.has(chat.id))
      .map(chat => [chat.id, chat.status]));
    return { pluginState, attention, activeApiChats, structuredStates, features: { deliveryReceipts: true, deliveryLookup: true, launchReceipts: true, agy: !!hub.agyEnabled, projectApiTasks: !!hub.structuredChat, projectExecutionV2: true, projectExecutionV3: true, localLlm: !!hub.structuredChat?.localAvailable?.(), hibernation: hub.supportsHibernation?.() === true, sidebar: config.sidebar && typeof config.sidebar === 'object' ? config.sidebar : null }, live, consoles, terms: termsOut, directBusy, consoleError: cons.error, favs: hub.liveFavs(), sessionGroups, disk: diskLow, consolesOff: config.consoles === false, services, buildId, uiRevision:hub.uiRevision, accountPrefs: accountPrefs.get(), projectRevisions };
  }

  const termSeenFile = baseDir ? path.join(baseDir, 'data', 'term-seen.json') : '';
  let termSeenCache = null;
  function loadTermSeen() {
    if (termSeenCache) return termSeenCache;
    const map = new Map();
    if (termSeenFile) try {
      const raw = JSON.parse(fs.readFileSync(termSeenFile, 'utf8'));
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) {
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) map.set(k, v);
        }
      }
    } catch {}
    termSeenCache = map;
    return map;
  }
  function saveTermSeen(map) {
    try {
      const entries = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 400);
      termSeenCache = new Map(entries);
      if (!termSeenFile) return;
      fs.mkdirSync(path.dirname(termSeenFile), { recursive: true });
      const tmp = `${termSeenFile}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(entries)), 'utf8');
      fs.renameSync(tmp, termSeenFile);
    } catch {}
  }

  const uiPrefsFile = baseDir ? path.join(baseDir, 'data', 'ui-prefs.json') : '';
  let uiPrefsCache = null;
  function loadUiPrefs() {
    if (uiPrefsCache) return uiPrefsCache;
    let obj = {};
    if (uiPrefsFile) try {
      const raw = JSON.parse(fs.readFileSync(uiPrefsFile, 'utf8'));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) obj = raw;
    } catch {}
    uiPrefsCache = obj;
    return obj;
  }
  function saveUiPrefs(patch) {
    const cur = { ...loadUiPrefs() };
    if (patch && typeof patch === 'object') {
      if (patch.sideStaleDays !== undefined) {
        const n = Number(patch.sideStaleDays);
        if (Number.isFinite(n) && n >= 0 && n <= 365) cur.sideStaleDays = Math.floor(n);
      }
      if (patch.dailyTokenBudget !== undefined) {
        const n = Number(patch.dailyTokenBudget);
        if (Number.isFinite(n) && n >= 0 && n <= 1_000_000_000) cur.dailyTokenBudget = Math.floor(n);
      }
      if (patch.sideStaleGroupDays && typeof patch.sideStaleGroupDays === 'object' && !Array.isArray(patch.sideStaleGroupDays)) {
        const clean = {};
        for (const [k, v] of Object.entries(patch.sideStaleGroupDays)) {
          if (typeof k !== 'string' || !k || k.length > 100) continue;
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0 && n <= 365) clean[k] = Math.floor(n);
        }
        cur.sideStaleGroupDays = clean;
      }
    }
    uiPrefsCache = cur;
    if (uiPrefsFile) try {
      fs.mkdirSync(path.dirname(uiPrefsFile), { recursive: true });
      const tmp = `${uiPrefsFile}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(cur, null, 2), 'utf8');
      fs.renameSync(tmp, uiPrefsFile);
    } catch {}
    return cur;
  }

  function pruneOldExitedTerms() {
    if (!hub.terms || typeof hub.forgetTerm !== 'function') return 0;
    const MAX_EXITED_AGE_MS = 48 * 3600 * 1000;
    const MAX_EXITED_KEEP = 15;
    const now = Date.now();
    const candidates = [];
    for (const t of hub.terms.values()) {
      if (t.exited === null) continue;
      if (t.clients?.size) continue;
      if (t.meta?.operator || t.meta?.projectTask || t.meta?.projectMerge || t.hibernation) continue;
      const lastAt = Number(t.turnEndedAt || t.lastOutputAt || t.lastInputAt || t.startedAt || 0);
      candidates.push({ t, lastAt });
    }
    if (!candidates.length) return 0;
    candidates.sort((a, b) => b.lastAt - a.lastAt);
    let removed = 0;
    for (let i = 0; i < candidates.length; i++) {
      const { t, lastAt } = candidates[i];
      if (i >= MAX_EXITED_KEEP || (lastAt > 0 && now - lastAt > MAX_EXITED_AGE_MS)) {
        try {
          hub.forgetTerm(t);
          removed++;
        } catch {}
      }
    }
    if (removed > 0) overviewStale();
    return removed;
  }
  if (baseDir && typeof setTimeout === 'function') {
    setTimeout(() => { try { pruneOldExitedTerms(); } catch {} }, 15_000).unref?.();
    setInterval(() => { try { pruneOldExitedTerms(); } catch {} }, 10 * 60_000).unref?.();
  }

  function overviewSnapshot() {
    if (ovSnap && Date.now() - ovAt < OV_TTL) return Promise.resolve(ovSnap);
    if (!ovBuilding) ovBuilding = buildOverview()
      .then((o) => { ovSnap = o; ovAt = Date.now(); return o; })
      .catch((err) => { if (ovSnap) return ovSnap; throw err; })
      .finally(() => { ovBuilding = null; });
    return ovBuilding;
  }

  async function handleStartOrNewTerm(p, req, res, body, send, { trackHandoff = false, continueFileRun = false, improvement, launchStamp, reserveAgy } = {}) {
    let b = await body(req);
    const failed = p === '/api/term/new' && b.kind === 'codex' && b.failedTermId
      ? hub.terms.get(String(b.failedTermId)) : null;
    const failedResume = codexResumeSessionId(failed);
    const recover = b.recoverFollowUp || b.recoverMissingSource === true;
    if (recover && !b.resume && failedResume && codexResumeFailure(hub, failed)) {
      b = { ...b, resume: failedResume, cwd: b.cwd || failed.cwd };
    }
    if (p === '/api/term/new' && b.kind === 'codex' && recover && !b.resume) {
      return send(res, 409, { error: 'Codex 복구에 필요한 원본 누락을 확인할 수 없습니다.', delivery: 'not-sent' });
    }
    const folders = b.folders;
    const windowParent = p === '/api/term/new' && windowParentOf(hub, b.windowParent);
    const parentSid = windowParent?.sessionId;
    if (parentSid && !windowParent.termId && !b.cwd && ['cmd', 'powershell', 'pwsh', 'ubuntu', 'gitbash'].includes(b.kind) &&
        (validStructuredId(parentSid) || validGeminiId(parentSid))) {
      const parent = validStructuredId(parentSid) ? hub.structuredChat?.load(parentSid) : hub.geminiChat?.load(parentSid);
      if (!parent || projects.hidden().has(parentSid)) return send(res, 404, { error: 'API ?? ??? ?? ? ????.' });
      b = { ...b, cwd: path.resolve(baseDir || __dirname, '..') };
    }
    const requestedCwd = b.cwd;
    const skipPermissions = b.skipPermissions;
    const execution = hub.workspaceExecution;
    if (folders !== undefined && !local(req)) throw new WorkspaceError(403, 'LOCAL_REQUIRED', 'Local access required');
    if (folders !== undefined && !execution) throw unsupported();
    const parentTermId = b.parentTermId == null ? '' : String(b.parentTermId);
    if (parentTermId && (!/^\d+$/.test(parentTermId) || !hub.terms.has(parentTermId))) {
      return send(res, 400, { error: '터미널 ID가 올바르지 않습니다.' });
    }

    const retry = p === '/api/projects/start' && b.retry === true;
    const submitDraft = retry && b.submitDraft === true;
    let projectTask, projectPrompt, launchAccount, projectRefsBlock = '';
    let reuseTerm, agentSource, preparedVault, mcpFallback;
    let projectRoot, projectSource;
    let recovery;
    const sourceOf = (cli, resume) => {
      const native = execution?.native(nativeFolderKey(index?.get(resume)?.agent || cli, resume));
      if (execution?.hasContext(native)) return native;
      return projectSource || (parentTermId ? execution?.forTerm(hub.terms.get(parentTermId)) : native);
    };
    const plan = (cli, cwd, resume) => execution?.plan({
      source: sourceOf(cli, resume), folders, cwd, matchCwd: !!projectTask, projectRoot,
      resumeKey: !recovery && !b.fork && (cli !== 'agy' || hasAgyCliConversation(resume)) ? nativeFolderKey(cli, resume) : '',
      skipPermissions, external: !projectTask && b.admin,
    });
    const existingInfo = async (t) => {
      await execution?.guardTerm(t);
      if (folders !== undefined) throw new WorkspaceError(409, 'FOLDERS_ALREADY_RUNNING', 'Folder settings can be applied when starting a new terminal');
      const context = local(req) && await execution?.describe(t);
      return { ...hub.termInfo(t), ...(context ? { folders: context } : {}), existing: true };
    };
    const retryReset = { reviewPaused: false, reviewStatus: '', reviewNote: '', retryCount: 0 };
    if (p === '/api/projects/start') {
      if (hub.deletingProjects.has(b.projectId)) return send(res, 409, { error: 'Project 기록을 삭제 중입니다.' });
      const project = projects.list().find((x) => x.id === b.projectId);
      const task = project?.tasks.find((x) => x.id === b.taskId);
      if (!task) return send(res, 404, { error: 'Project 작업을 찾을 수 없습니다.' });
      if (improvement && ((task.version || '') !== improvement.version || ['review', 'merge'].includes(task.stage))) {
        return send(res, 409, { error: '작업의 버전 또는 상태가 바뀌었습니다. 카드를 다시 확인하세요.' });
      }
      if (improvement && task.after.some(id => project.tasks.find(item => item.id === id)?.stage !== 'done')) {
        return send(res, 409, { error: '선행 작업이 완료된 뒤 개선 요청을 보낼 수 있습니다.', canRetry: true });
      }
      if (task.stage === 'done' && !improvement) return send(res, 409, { error: '완료된 작업입니다. 상태를 바꾼 뒤 시작하세요.' });
      if (retry && task.stage !== 'doing' && !improvement) return send(res, 409, { error: '진행 단계의 작업만 다시 시작할 수 있습니다.' });
      projectTask = { projectId: project.id, taskId: task.id };
      const harnessState = hub.projectHarness?.get ? hub.projectHarness.get() : null;
      const resolved = resolveTaskConfig(project, task, harnessState);
      agentSource = resolved.agentSource;
      const parentTask = resolved.parent;
      let kind = resolved.agent;
      let accountId = resolved.account;
      let model = resolved.model;
      let effort = resolved.effort;
      const workspace = versionWorkspace(project, task.version);
      if (!workspace) return send(res, 409, { error: '이 버전에서 이어 작업을 먼저 시작하세요.' });
      const isolated = workspace !== project.cwd;
      const worktree = !isolated && task.worktreePath;
      const plannedCwd = worktree || workspace;
      if (isolated && !fs.statSync(workspace, { throwIfNoEntry: false })?.isDirectory()) return send(res, 409, { error: '버전 작업 폴더를 찾을 수 없습니다.' });
      if (isolated && b.resume) {
        const prior = index.get(b.resume);
        if (!prior?.cwd || path.relative(workspace, prior.cwd) !== '') return send(res, 409, { error: '이 버전의 작업 폴더에서 시작한 세션만 이어갈 수 있습니다.' });
      }
      const existing = [...hub.terms.values()].findLast((t) => {
        const agent = hub.agentOf(t);
        const sameCli = agent === kind && projectAccountKey(t.account?.id) === projectAccountKey(accountId);
        const sameFallback = task.lastRun?.termId === t.id && task.lastRun?.mcpFallback?.from === kind && agent === project.mcpFallbackAgent;
        return t.exited === null && t.meta.projectTask?.projectId === project.id && t.meta.projectTask.taskId === task.id
          && (sameCli || (!improvement && sameFallback))
          && (!(isolated || improvement) || (t.cwd && path.relative(plannedCwd, t.cwd) === ''));
      });
      const last = hub.terms.get(task.lastRun?.termId);
      projectRoot = project.cwd || workspace;
      projectSource = task.lastRun?.folderSource || (last && execution?.forTerm(last));
      if (improvement && !existing && [...hub.terms.values()].some(term => term.exited === null
        && term.meta?.projectTask?.projectId === project.id && term.meta.projectTask.taskId === task.id)) {
        return send(res, 409, { error: '이 카드에 다른 CLI 계정이나 작업 폴더의 세션이 열려 있습니다. 해당 터미널을 먼저 확인하세요.' });
      }
      if (improvement && !existing && task.lastRun) {
        const chats = new Set(projects.listSubChats(project.id, task.id).map(chat => chat.sessionId));
        const recorded = projects.records(project.id).findLast(sid => !chats.has(sid) && projects.recordTask(project.id, sid) === task.id);
        const sid = (last && hub.termSessionId?.(last)) || task.lastSessionId || recorded;
        const previous = sid && index?.get(sid);
        const previousAccount = sid && (projects.recordAccount(project.id, sid) || last?.account?.id || '');
        if (!previous?.cwd || previous.agent !== kind || projectAccountKey(previousAccount) !== projectAccountKey(accountId)
          || path.relative(plannedCwd, previous.cwd) !== '') {
          return send(res, 409, { error: '같은 CLI 계정과 작업 폴더의 이전 세션을 확인할 수 없습니다. 별도 작업으로 시작하세요.' });
        }
        b.resume = sid;
      }
      if (folders !== undefined && requestedCwd) {
        await execution.plan({ folders, cwd: requestedCwd, projectRoot, skipPermissions });
      }
      if (!existing || folders !== undefined) await plan(kind, plannedCwd, b.resume);
      if (retry && !improvement && last && task.reviewPaused && deliveryError(task.reviewNote) && projectDeliveryResult(hub, last)) {
        return send(res, 200, { ...hub.termInfo(last), existing: true, resultReceived: true });
      }
      if (existing) {
        const result = await existing.spawnResult;
        if (result?.error) return send(res, 502, { error: 'CLI를 시작하지 못했습니다. 설치 경로를 확인하세요.' });
        let info = await existingInfo(existing);
        if ((retry || improvement) && info.startupBlock && !existing._projectDispatchPending && hub.confirmTerminalStartup
            && existing.meta?.trustStartupHooks === true && !existing.meta?.remoteRun) {
          const screen = (hub.readTermForInput || hub.readTerm)(existing, Math.max(40, existing.rows || 0)).join('\n');
          if (startupResponse(stripAnsi?.(screen) || screen, info.startupBlock, true)) {
            await hub.confirmTerminalStartup(existing, { trustHooks: true });
            info = await existingInfo(existing);
          }
        }
        if (result || existing.pid) hub.fileRuns?.recoverStart(existing);
        if (improvement && (info.status === 'busy' || info.needsInput || info.startupBlock || existing._projectDispatchPending
          || existing._promptSubmission || existing._queuedChatSubmitting || queuedChat.items(existing).length)) {
          if (improvement.prompt && ['codex', 'claude', 'agy'].includes(kind) && task.stage === 'doing' && !task.reviewPaused
            && task.lastRun?.termId === existing.id && !info.startupBlock) {
            try {
              await execution?.guardTerm(existing);
              const item = await queuedChat.enqueue(existing, improvement.prompt,
                prepareProjectPrompt(baseDir, improvement.prompt, existing.meta?.cmd, true), false,
                { id: improvement.requestId, projectId: project.id, taskId: task.id, version: improvement.version,
                  agent: kind, account: projectAccountKey(accountId), cwd: plannedCwd });
              return send(res, 200, { ...info, id: existing.id, queued: true, queueId: item.id });
            } catch (error) {
              return send(res, 409, { error: error.message, canRetry: true, termId: existing.id });
            }
          }
          return send(res, 409, { error: '현재 세션의 작업이나 입력이 끝난 뒤 다시 보내세요.', canRetry: true, termId: existing.id });
        }
        if (!retry || existing._projectDispatchPending) return send(res, 200, { ...info, existing: true });
        if (info.status === 'busy') {
          if (!info.startupBlock && !submitDraft && task.reviewPaused && ['error', 'rejected'].includes(task.reviewStatus)) {
            const current = projects.list().find((item) => item.id === project.id);
            if (current?.tasks.some((item) => item.id === task.id && item.stage === 'doing' && item.reviewPaused
              && ['error', 'rejected'].includes(item.reviewStatus))) {
              projects.save({ ...current, tasks: current.tasks.map((item) => item.id === task.id ? { ...item, ...retryReset } : item) });
              existing._projectBusySeen = true;
              existing._idleStreak = 0;
              existing._projectDispatchedAt = Date.now();
              overviewStale();
            }
          }
          return send(res, 200, { ...info, existing: true, alreadyRunning: true });
        }
        const rows = Math.max(40, existing.rows || 0);
        const raw = (hub.readTermForInput || hub.readTerm)(existing, rows).join('\n');
        const cursor = hub.isCodexTerm?.(existing) ? hub.termCursorLine?.(existing, rows) : undefined;
        const draft = composerText(stripAnsi?.(raw) || raw, cursor);
        const pending = existing._pendingPromptDraft;
        const knownDraft = pending?.draft === draft && pending?.inputSeq === existing._interactiveInputSeq;
        const automaticDraft = existing.meta.projectDelivery && !existing._interactiveInputSeq
          && existing.lastInputAt === existing.meta.spawnedAt;
        const preserveDraft = !info.startupBlock && !submitDraft && !automaticDraft && (
          (draft && !isPlaceholder(draft) && !knownDraft) ||
          (draft == null && task.reviewPaused && task.reviewStatus === 'error')
        );
        if (improvement && preserveDraft) return send(res, 409, { error: '터미널에 작성 중인 입력이 있습니다.', canRetry: true, termId: existing.id });
        if (info.startupBlock !== 'term-dumb' && !preserveDraft) {
          reuseTerm = existing;
          kind = hub.agentOf(existing);
          mcpFallback = task.lastRun?.mcpFallback;
        }
        if (improvement && !reuseTerm) return send(res, 409, { error: '기존 터미널에서 입력 상태를 먼저 확인하세요.', canRetry: true, termId: existing.id });
      }
      if (submitDraft && (kind !== 'codex' || String(b.termId || '') !== reuseTerm?.id)) {
        return send(res, 409, { error: 'Codex 입력창에서 작업 내용이 확인되지 않았습니다.' });
      }
      if (!hub.projectAgents.includes(kind)) return send(res, 400, { error: '작업 설계에서 CLI를 다시 선택하세요.' });
      if (!isolated) hub.ensureProjectDir(workspace);
      if (!path.isAbsolute(workspace) || !fs.statSync(workspace, { throwIfNoEntry: false })?.isDirectory()) return send(res, 400, { error: '작업 설계에서 존재하는 작업 폴더의 전체 경로를 입력하세요.' });
      if (worktree && (!path.isAbsolute(worktree) || !fs.statSync(worktree, { throwIfNoEntry: false })?.isDirectory())) return send(res, 409, { error: '격리 작업 폴더를 찾을 수 없습니다.' });
      if (!reuseTerm) {
        const prepare = (cli, requiredSkills) => hub.unifiedVault?.prepareLaunch(cli, {
          env: { ...hub.cleanEnv?.(), ...launchAccount.env },
          native: cli !== 'codex' || !/^wsl(?:\.exe)?$/i.test(path.basename(hub.codexLaunch().cmd)),
          resume: !!b.resume,
          cwd: worktree || workspace,
          requiredSkills,
          fallbackAgent: project.mcpFallbackAgent,
        });
        try { launchAccount = hub.projectAccounts.resolve(kind, accountId); } catch (e) { return send(res, 400, { error: e.message }); }
        preparedVault = await prepare(kind);
        const fallback = project.mcpFallbackAgent;
        if ((!improvement || improvement.newTask) && preparedVault?.blocked?.every(({ reason }) => reason === 'mcp-unsupported')
          && fallback && fallback !== kind && hub.projectAgents.includes(fallback)
          && (!b.resume || (index?.get(b.resume)?.agent || task.lastRun?.agent) === fallback)) {
          mcpFallback = { from: kind, reason: requiredMcpMessage(preparedVault.blocked) };
          kind = fallback;
          accountId = kind === project.agent ? project.account : '';
          model = kind === project.agent ? project.model : '';
          effort = kind === project.agent ? project.effort : '';
          try { launchAccount = hub.projectAccounts.resolve(kind, accountId); }
          catch (e) {
            launchAccount = null;
            mcpFallback.error = e.message;
          }
          if (launchAccount) preparedVault = await prepare(kind, preparedVault.requiredSkills);
        }
        // The AGY login is shared. Other CLIs can start together even with AGY configured as a fallback.
        if (kind === 'agy' && !preparedVault?.blocked) await reserveAgy();
        const latest = projects.list().find((candidate) => candidate.id === project.id);
        const latestTask = latest?.tasks.find((candidate) => candidate.id === task.id);
        if (!latestTask || latestTask.stage === 'done' || hub.deletingProjects.has(project.id)) {
          return send(res, 409, { error: '실행 준비 중에 프로젝트 또는 작업 상태가 변경되었습니다.' });
        }
        if (preparedVault?.blocked) {
          const message = `필수 MCP 준비 실패 · ${requiredMcpMessage(preparedVault.blocked)}${mcpFallback?.error ? ` · ${mcpFallback.error}` : ''}`;
          const block = { agent: kind, source: agentSource, message, ...(mcpFallback ? { mcpFallback } : {}) };
          projects.recordVaultRun(project.id, [task.id], 'terminal', kind, preparedVault.vault);
          projects.save(latest, { taskLaunchBlock: { taskId: task.id, block } });
          overviewStale();
          return send(res, 409, { error: message });
        }
      }
      b = { kind, trustStartupHooks: b.trustStartupHooks, cwd: worktree || workspace, title: parentTask ? `${parentTask.title} › ${task.title}` : task.title, skipPermissions: b.skipPermissions !== false, model, effort, resume: typeof b.resume === 'string' ? b.resume.trim() : '', _autoDispatch: b.autoDispatch !== false && b._autoDispatch !== false, _rawPrompt: b._rawPrompt || '' };
      const parts = parentTask ? [`[상위 작업: ${parentTask.title}]`, parentTask.detail ? parentTask.detail.slice(0, 600) : '', `[서브 개발 작업: ${task.title}]`, task.detail] : [task.title, task.detail];
      const harnessBlock = buildTaskHarnessPrompt(project, task, kind, harnessState);
      if (task.checks?.length) parts.push(require('./project-checks').instructions(task));
      parts.push(require('./project-response').instructions);
      parts.push(require('./project-ownership').instructions(task, project));
      if (harnessBlock) parts.push(harnessBlock);
      const depNotes = (task.prerequisites || task.after || [])
        .map((id) => project.tasks.find((x) => x.id === id))
        .filter((d) => d && d.stage === 'done' && (d.lastOutput || d.reviewNote))
        .map((d) => `- [${d.title}]${d.reviewNote ? ` (검토: ${d.reviewNote.slice(0, 200)})` : ''}\n  ${String(d.lastOutput || '').slice(0, 600)}`)
        .join('\n');
      if (depNotes) parts.push(`[선행 작업 완료 결과]\n${depNotes}`);
      projectRefsBlock = hub.projectRefs?.promptBlock ? hub.projectRefs.promptBlock(project.id, task.version) : '';
      if (projectRefsBlock) parts.push(projectRefsBlock);
      const fullTaskPrompt = parts.filter(Boolean).join('\n\n');
      if (!b._rawPrompt) b._rawPrompt = fullTaskPrompt;
      const version = project.versions?.find((item) => item.number === task.version);
      if (version) b._rawPrompt = `[Project version: v${version.number}]\n${version.goal}\n\n${b._rawPrompt}`;
    }
    if (b.resume && !b.fork && !projectTask && (!b.recoverFollowUp || b.recoverMissingSource === true)) {
      const existingTerm = [...hub.terms.values()].find((x) => x.exited === null && hub.termSessionId(x) === b.resume);
      if (existingTerm) {
        if (folders !== undefined) await plan(b.kind, requestedCwd, b.resume);
        return send(res, 200, await existingInfo(existingTerm));
      }
    }
    if (p === '/api/term/new' && b.kind === 'codex' && b.resume) {
      let doc = index.get(b.resume);
      const file = doc?.file || (validSessionId(b.resume) && transcriptFile(hub, b.resume));
      const broken = (failedResume === b.resume && codexResumeFailure(hub, failed)) || await missingCodexSource(file);
      const followUp = typeof b.recoverFollowUp === 'string' ? b.recoverFollowUp.trim() : '';
      const recoverOnOpen = b.recoverMissingSource === true;
      if (broken && ((!followUp && !recoverOnOpen) || b.admin)) {
        return send(res, 409, { error: MISSING_SOURCE_MESSAGE, code: MISSING_SOURCE, delivery: 'not-sent' });
      }
      if (broken) {
        if (!doc?.msgs?.length && file) {
          await index.updateFile?.(file).catch(() => {});
          doc = index.get(b.resume) || doc;
        }
        recovery = { doc, followUp };
      } else if (followUp && !recoverOnOpen) {
        return send(res, 409, { error: 'Codex 복구에 필요한 원본 누락을 확인할 수 없습니다.', delivery: 'not-sent' });
      }
    }
    if (p === '/api/term/new' && b.isolateWorktree === true && !b.resume && !projectTask && !reuseTerm) {
      if (!requestedCwd) return send(res, 400, { error: '격리 Git worktree를 만들 작업 폴더를 입력하세요.' });
      try {
        const wt = createBranchCheckpointWorktree(requestedCwd);
        requestedCwd = wt.branchCwd;
        b.cwd = wt.branchCwd;
      } catch (err) {
        return send(res, 400, { error: err.message || '격리 Git worktree를 만들지 못했습니다.' });
      }
    }
    let workspaceLaunch = reuseTerm ? null : await plan(b.kind, projectTask ? b.cwd : requestedCwd, b.resume);
    const yolo = !workspaceLaunch && b.skipPermissions !== false;
    let cmd, args = [], title;
    if (b.kind === 'claude') {
      cmd = 'claude.exe';
      if (!b.resume) args.push('--session-id', crypto.randomUUID());
      if (b.resume) args.push('--resume', b.resume);
      if (b.resume && b.fork) {
        args.push('--fork-session');
        if (workspaceLaunch) args.push('--session-id', crypto.randomUUID());
      }
      if (yolo) args.push('--dangerously-skip-permissions');
      args.push(...cliModelEffortArgs('claude', b.model, b.effort));
      title = b.resume ? `claude --resume ${b.resume.slice(0, 8)}` : 'claude';
    } else if (b.kind === 'codex') {
      const extra = [];
      if (projectTask) extra.push('-c', `shell_environment_policy.set.HUB_PROJECT_RUN_ID="${crypto.randomUUID()}"`);
      if (yolo) extra.push('--dangerously-bypass-approvals-and-sandbox');
      extra.push(...cliModelEffortArgs('codex', b.model, b.effort));
      if (!recovery && b.resume && /^[\w-]+$/.test(b.resume)) extra.push('resume', b.resume);
      ({ cmd, args } = hub.codexLaunch(extra));
      title = recovery ? `(복구) ${String(recovery.doc?.title || 'Codex').split('\n')[0].slice(0, 60)}`
        : b.resume ? `codex resume ${b.resume.slice(0, 8)}` : 'codex';
    } else if (b.kind === 'cursor') {
      const ca = [config.cursorAgent, path.join(os.homedir(), 'AppData', 'Local', 'cursor-agent', 'cursor-agent.cmd')].find((f) => f && fs.existsSync(f)) || 'cursor-agent.cmd';
      cmd = 'cmd.exe'; args = ['/c', ca];
      if (b.resume && /^[\w-]+$/.test(b.resume)) args.push('--resume', b.resume);
      title = 'Cursor agent';
    } else if (b.kind === 'agy') {
      if (hub.agyEnabled === false) return send(res, 400, { error: 'Antigravity 지원이 꺼져 있습니다 (config.json "antigravity": true)' });
      cmd = hub.agyExe();
      if (b.resume && /^[\w-]+$/.test(b.resume) && hasAgyCliConversation(b.resume)) args.push('--conversation', b.resume);
      else if (b.continue) args.push('--continue');
      if (yolo) args.push('--dangerously-skip-permissions');
      args.push(...cliModelEffortArgs('agy', b.model, b.effort));
      title = b.resume ? `agy ${b.resume.slice(0, 8)}` : 'agy';
    } else {
      try { ({ cmd, args, title } = await systemShell(b.kind) || await systemShell('powershell')); }
      catch (e) { return send(res, 400, { error: e.message }); }
    }

    let cwd = b.cwd;
    if (!projectTask && b.admin) {
      const workCwd = cwd || os.homedir();
      return send(res, 200, hub.launchExternalWindow({ cwd: workCwd, title, cmd, args, openMode: 'external', admin: true }));
    }
    if (!projectTask && (b.kind === 'agy' || b.kind === 'codex') && b.resume) { const d = index.get(b.resume); if (d?.cwd && (b.kind !== 'agy' || d.agent === 'agy')) cwd = d.cwd; }
    if (b.kind === 'claude' && b.resume) {
      const d = index.get(b.resume);
      if (d) { await index.updateFile(d.file); if (!projectTask && d.cwd) cwd = d.cwd; }
      const live = liveSessions().find((s) => s.sessionId === b.resume);
      if (live && !b.fork) return send(res, 409, { error: `이 세션은 이미 실행 중입니다 (pid ${live.pid}). 그 창에서 이어가세요.` });
    }
    if (!launchAccount && b.account && !/^(__cli__:|default$|agy-cli$)/.test(String(b.account))) {
      try { launchAccount = hub.projectAccounts.resolve(b.kind, String(b.account)); }
      catch (e) { if (String(b.account) !== 'auto-codex') return send(res, 400, { error: e.message, delivery: 'not-sent' }); }
    }
    // several ChatGPT logins and no account chosen: a new codex terminal starts on the one with the most quota left
    if (!launchAccount && !reuseTerm && !projectTask && b.kind === 'codex' && !b.account && hub.config.codexAutoPick !== false) {
      try {
        const list = hub.CA.accounts(hub.USAGE_DIR);
        if (list.length > 1) {
          const pick = (await hub.codexCandidates(null)).candidates.filter((c) => c.usable).sort((x, y) => y.score - x.score)[0];
          const acc = pick && list.find((x) => x.id === pick.id);
          if (acc && !acc.main) launchAccount = { env: hub.CA.envFor(acc), account: { id: acc.id, label: pick.label, kind: 'codex' } };
        }
      } catch {}
    }
    if (!reuseTerm && launchAccount?.switchAgySwap) {
      try { await hub.ensureAgySwap(launchAccount); } catch (e) { return send(res, 502, { error: `Antigravity 계정 전환 실패: ${e.message}` }); }
    } else if (!reuseTerm && b.kind === 'agy' && !launchAccount?.account && hub.agySwap.available()) {
      const activeSwap = (hub.agySwap.getFast().accounts || []).find((a) => a.active);
      if (activeSwap) launchAccount = { ...launchAccount, account: { id: activeSwap.id, label: activeSwap.name ? `${activeSwap.name} (${activeSwap.email})` : activeSwap.email, kind: 'agy', email: activeSwap.email } };
    }
    let fileRun;
    if (projectTask && hub.fileRuns) {
      try {
        fileRun = await hub.fileRuns.prepare(projectTask.projectId, projectTask.taskId, cwd, continueFileRun, { reopen: !!improvement });
      } catch (error) {
        const message = `시작 스냅샷 저장 실패: ${error.message}`;
        const latest = projects.list().find((p) => p.id === projectTask.projectId);
        if (latest?.tasks.some((task) => task.id === projectTask.taskId && task.stage !== 'done')) {
          const block = { agent: b.kind, source: agentSource, message };
          projects.save(latest, { taskLaunchBlock: { taskId: projectTask.taskId, block } });
          overviewStale();
        }
        return send(res, 409, { error: message });
      }
      if (fileRun) Object.assign(projectTask, { fileRunId: fileRun.id, agentSource, trackHandoff });
    }
    if (projectTask) {
      if (b._autoDispatch && !submitDraft) b._rawPrompt = prepareProjectPrompt(baseDir, b._rawPrompt, reuseTerm?.meta?.cmd || cmd);
      if (b._autoDispatch) projectPrompt = fingerprint(b._rawPrompt);
    }
    if (reuseTerm) await execution?.guardTerm(reuseTerm);
    else {
      const current = await plan(b.kind, projectTask ? cwd : requestedCwd, b.resume);
      if (!!current !== !!workspaceLaunch) throw new WorkspaceError(409, 'REVISION_CONFLICT', 'Folder settings changed during launch');
      workspaceLaunch = current;
    }
    let remoteLaunch = null;
    if (!reuseTerm && b.remoteHost) {
      if (!hub.remoteCli) return send(res, 400, { error: '원격 CLI 모듈이 비활성화되어 있습니다.' });
      try {
        remoteLaunch = await hub.remoteCli.prepareIsolatedLaunch({
          hostId: String(b.remoteHost),
          cli: b.kind,
          cwd: String(b.remoteCwd || ''),
          args,
          authEnv: launchAccount?.env || {},
          accountLabel: launchAccount?.account?.label || '',
        });
      } catch (error) {
        return send(res, error.status || 400, { error: error.message });
      }
    }
    const trustStartupHooks = b.trustStartupHooks === true || (b.trustStartupHooks !== false
      && (b.skipPermissions !== false || !!improvement) && (b.fork || !workspaceLaunch));
    const t = reuseTerm || (remoteLaunch
      ? hub.createTerm({
        cwd: os.homedir(),
        cmd: remoteLaunch.cmd,
        args: remoteLaunch.args,
        env: remoteLaunch.env,
        title: b.title || remoteLaunch.title,
        account: launchAccount?.account || null,
        model: b.model || '',
        effort: b.effort || '',
        parentTermId,
        windowParent,
        agent: b.kind,
        remoteRun: remoteLaunch.remoteMeta, launchStamp,
      })
      : hub.createTerm({ cwd, cmd, args, title: b.title || title, ...launchAccount, model: b.model || '', effort: b.effort || '', projectTask, projectPrompt, parentTermId, windowParent, agent: projectTask ? b.kind : undefined, preparedVault, workspaceLaunch, workspaceCli: b.kind, trustStartupHooks, rememberPreferences:b.rememberPreferences, launchStamp }));
    const result = await t.spawnResult;
    if (result?.error || (!result && !reuseTerm)) {
      if (!reuseTerm) hub.terms.delete(t.id);
      return send(res, result?.error ? 502 : 503, { error: result?.error
        ? 'CLI를 시작하지 못했습니다. 설치 경로를 확인하세요.'
        : '터미널 호스트의 응답이 없습니다. 상태를 확인하세요.', ...(recovery && { delivery: 'not-sent' }) });
    }
    if (!remoteLaunch && !reuseTerm && !t.startupResult && (b.fork || (!projectTask && ['claude', 'codex', 'agy'].includes(b.kind))
        || (projectTask && b._autoDispatch && trustStartupHooks))) {
      autoConfirmBranchStartupPrompts(hub, t, 18000, {
        trustHooks: trustStartupHooks,
      }).catch(error => console.error('[pty] startup confirmation:', error.message));
    }
    if (b.rememberPreferences !== false && !projectTask && ['claude', 'codex', 'agy'].includes(b.kind) && (b.model !== undefined || b.effort !== undefined || launchAccount?.account?.id)) {
      accountPrefs.save({ account: launchAccount?.account?.id || b.account || '', agent: b.kind, model: b.model || '', effort: b.effort || '' });
    }
    if (recovery) {
      const messages = recovery.doc?.msgs?.length ? recovery.doc.msgs : transcript(b.resume, 80)?.messages || [];
      const { file, instruction } = writeBranchContextFile({
        uploadsDir: path.join(baseDir, 'data', 'project-prompts'), sourceSessionId: b.resume,
        sourceTitle: recovery.doc?.title, sourceAgent: 'codex', targetAgent: 'codex',
        cwd, messages, atIndex: messages.length - 1, followUp: recovery.followUp, preserveHistory: true,
      });
      conversationBranches?.addBranch({
        parentSessionId: b.resume, childSessionId: null, termId: t.id, sourceAgent: 'codex', targetAgent: 'codex',
        mode: 'handoff', atIndex: Math.max(0, messages.length - 1), branchTitle: title,
        anchorText: path.basename(file), native: false,
      });
      overviewStale();
      let ready = false;
      try {
        await waitForTerminalInput(hub, t);
        ready = true;
        await dispatchTerminalPrompt(hub, t, instruction, { cli: 'codex' });
      } catch (error) {
        return send(res, 409, { error: error.message, delivery: ready ? error.delivery : 'not-sent', term: hub.termInfo(t) });
      }
      return send(res, 200, { ...hub.termInfo(t), recovered: true, submittedText: instruction });
    }
    if (projectTask) {
      if (reuseTerm && projectPrompt && !t.meta.projectPrompt && !hub.termSessionId?.(t)) {
        t.meta.projectPrompt = projectPrompt;
        await hub.ptyPost?.(t.id, '/meta', { id: t.id, meta: { projectPrompt } });
      }
      const latest = projects.list().find((p) => p.id === projectTask.projectId);
      const latestTask = latest?.tasks.find((x) => x.id === projectTask.taskId);
      if (!latestTask) return send(res, 404, { error: 'Project 작업을 찾을 수 없습니다.' });
      if (improvement && ((latestTask.version || '') !== improvement.version || ['review', 'merge'].includes(latestTask.stage))) {
        return send(res, 409, { error: '작업 시작 중 버전 또는 상태가 바뀌었습니다. 카드를 다시 확인하세요.' });
      }
      if (retry && latestTask.stage !== 'doing' && !improvement) return send(res, 409, { error: '진행 단계의 작업만 다시 시작할 수 있습니다.' });
      const run = { agent: hub.agentOf(t) || b.kind, source: agentSource, termId: t.id, ...(mcpFallback ? { mcpFallback } : {}),
        startedAt: Date.now() };
      if (t.meta?.spawnedAt) run.folderSource = { termKey: `term:${t.id}`, generation: t.meta.spawnedAt };
      if (fileRun) run.fileRunId = fileRun.id;
      projects.save({
        ...latest,
        tasks: latest.tasks.map((x) => x.id === projectTask.taskId ? {
          ...x,
          stage: improvement || x.stage === 'planned' ? 'doing' : x.stage,
          ...(improvement?.newTask ? { autoExclude: false } : {}),
          ...(retry ? retryReset : {}),
        } : x),
      }, { taskRun: { taskId: projectTask.taskId, run, trackHandoff },
        ...(fileRun ? { fileRun: { ...fileRun, startedAt: fileRun.startedAt || Date.now() } } : {}) });
      if (retry) {
        for (const prior of hub.terms.values()) {
          if (prior.meta?.projectTask?.projectId !== projectTask.projectId || prior.meta.projectTask.taskId !== projectTask.taskId) continue;
          prior._projectBusySeen = false;
          prior._idleStreak = 0;
          prior._projectDispatchedAt = 0;
        }
      }
      overviewStale();
      if (b._autoDispatch && b._rawPrompt) {
        const rawPrompt = b._rawPrompt;
        t._projectDispatchPending = true;
        t._projectDispatchResult = (async () => {
          if (!await waitForProjectStartup(hub, t)) return;
          t._projectHookEscapeSent = false;
          const cli = hub.agentOf(t) || 'claude';
          const dispatchedAt = Date.now();
          const delivery = { at: dispatchedAt, digest: fingerprint(rawPrompt) };
          t.meta.projectDelivery = delivery;
          await hub.ptyPost?.(t.id, '/meta', { id: t.id, meta: { projectDelivery: delivery } });
          if (trackHandoff && !latestTask.handoff?.termId) {
            if (!projects.advanceHandoff?.(projectTask, t.id, dispatchedAt, 'delivered')) {
              throw new Error('후속 작업 전달 중 프로젝트의 실행 상태가 바뀌었습니다.');
            }
            overviewStale();
          } else projects.markExecution?.(projectTask, t.id, 'delivered', dispatchedAt);
          t._projectBusySeen = await dispatchTerminalPrompt(hub, t, rawPrompt, { cli, submitDraft, resend: retry && !improvement });
          t._projectDispatchedAt = dispatchedAt;
          if (trackHandoff && projects.advanceHandoff?.(projectTask, t.id, dispatchedAt, 'confirmed')) overviewStale();
          else if (projects.markExecution?.(projectTask, t.id, 'writing')) overviewStale();
        })().catch((e) => {
          if (deliveryError(e.message) && projectDeliveryResult(hub, t)) {
            t._projectBusySeen = true;
            t._projectDispatchedAt = t.meta.projectDelivery.at;
            return;
          }
          const latest = projects.list().find((p) => p.id === projectTask.projectId);
          if (hub.terms.has(t.id) && latest?.tasks.some((x) => x.id === projectTask.taskId && x.stage === 'doing' && x.lastRun?.termId === t.id)) {
            projects.save({ ...latest, tasks: latest.tasks.map((x) => x.id === projectTask.taskId
              ? { ...x, stage: 'doing', reviewPaused: true, reviewStatus: 'error', reviewNote: e.message || String(e) } : x) });
            overviewStale();
          }
          return e.message || String(e);
        }).catch((e) => {
          console.error('[project-dispatch]', e.message);
          return e.message || String(e);
        }).finally(() => { t._projectDispatchPending = false; });
      }
    }
    const context = local(req) && await execution?.describe(t);
    return send(res, 200, { ...hub.termInfo(t), ...(context ? { folders: context } : {}), ...(projectRefsBlock ? { refsBlock: projectRefsBlock } : {}), ...(retry ? { restarted: true } : {}) });
  }

  async function startProjectTask(req, res, draft, send, options) {
    const key = `${draft.projectId}:${draft.taskId}`;
    if (projects.hasUnconfirmedSubChat?.(draft.projectId, draft.taskId)) {
      return send(res, 409, { error: '이 카드의 미확인 실행이 끝났는지 확인한 뒤 계속하세요.', canRetry: true });
    }
    if (startingTasks.has(key)) return send(res, 409, { error: '작업을 시작하는 중입니다.', ...(options?.improvement ? { canRetry: true } : {}) });
    startingTasks.add(key);
    let releaseAgy;
    const reserveAgy = () => {
      const prior = agyLaunch;
      agyLaunch = new Promise(resolve => { releaseAgy = resolve; });
      return prior;
    };
    try {
      const project = projects.list().find(item => item.id === draft.projectId);
      const task = project?.tasks.find(item => item.id === draft.taskId);
      if (task && (project.autopilot || task.leaderTurnId || project.maxConcurrent)
        && !require('./project-capacity').freeSlots(hub, project, task.id)) {
        return send(res, 409, { error: '동시 실행 한도에 도달했습니다. 진행 중인 작업이 끝난 뒤 다시 시도하세요.', canRetry: true });
      }
      if (task?.stage === 'planned') {
        const { dependencies, children } = require('./project-dependencies');
        const index = new Map(project.tasks.map(t => [t.id, t]));
        if (children(project).has(task.id)) return send(res, 409, { error: '하위 작업 완료 후 검토', canRetry: true });
        if (dependencies(task, index).some(id => index.get(id)?.stage !== 'done')) {
          return send(res, 409, { error: '선행 작업이 완료되면 시작할 수 있습니다.', canRetry: true });
        }
        if (task.dispatchWait && !task.autoExclude && (project.autopilot || task.leaderTurnId)) {
          return send(res, 409, { error: task.dispatchWait.message, canRetry: true });
        }
      }
      if (task?.reviewStatus === 'retry-queued') {
        return send(res, 409, { error: '수정 작업이 이미 실행 대기 중입니다.', canRetry: true });
      }
      if (task) {
        const active = project.tasks.map(t => startingTasks.has(project.id + ':' + t.id) ? { ...t, stage: 'doing' } : t);
        const conflict = require('./project-dispatch').owner(project, task, active);
        if (conflict) return send(res, 409, { error: conflict.message, canRetry: true });
      }
      if (task?.apiExecution) {
        try {
          const result = await require('./project-api-task').startProjectApiTask(hub, project, task, draft, options?.improvement);
          return send(res, 200, result);
        } catch (error) { return send(res, 409, { error: error.message, canRetry: true }); }
      }
      if (task?.lastRun?.apiChatId && hub.structuredChat?.wait(task.lastRun.apiChatId)) {
        return send(res, 409, { error: '이 카드의 API 대화가 끝난 뒤 CLI로 실행하세요.', canRetry: true });
      }
      return await handleStartOrNewTerm('/api/projects/start', req, res, async () => draft, send, { ...options, reserveAgy });
    }
    catch (error) {
      if (!(error instanceof WorkspaceError)) throw error;
      return send(res, error.status, workspaceFailure(error, req));
    }
    finally { releaseAgy?.(); startingTasks.delete(key); }
  }

  hub.isProjectTaskStarting = (projectId, taskId) => startingTasks.has(`${projectId}:${taskId}`);
  hub.submitProjectImprovement = input => projectImprovement(projects, input, async improvement => {
    const { projectId, taskId, prompt, newTask } = improvement;
    let response;
    await startProjectTask(null, null, { projectId, taskId, retry: !newTask, skipPermissions: false, _rawPrompt: prompt },
      (_res, status, data) => { response = { status, data }; }, { improvement });
    const { status, data } = response;
    if (status >= 400) return { state: data.canRetry ? 'waiting' : 'failed', error: data.error, termId: data.termId };
    if (data.apiChatId) return { state: 'sent', apiChatId: data.apiChatId };
    if (data.queued) return { state: 'queued', termId: data.id, queueId: data.queueId };
    const term = hub.terms.get(data.id);
    if (!term?._projectDispatchResult || data.existing) return { state: 'uncertain', termId: data.id, error: '기존 터미널에서 전송을 확인하세요.' };
    const error = await term._projectDispatchResult;
    return term.exited !== null || error ? { state: 'uncertain', termId: term.id, error: error || '터미널 연결이 끊어졌습니다.' }
      : { state: 'sent', termId: term.id };
  });
  hub.startProjectTaskById = async (projectId, taskId, { autoDispatch = true, resume = '', rawPrompt: overridePrompt = '', trackHandoff = false } = {}) => {
    let status = 200;
    let payload = null;
    await startProjectTask(null, null, { projectId, taskId, _autoDispatch: autoDispatch, _rawPrompt: overridePrompt, resume },
      (_res, code, data) => { status = code; payload = data; },
      { trackHandoff, continueFileRun: Boolean(overridePrompt) }
    );
    if (status >= 400) return { error: payload?.error || `HTTP ${status}` };
    if (autoDispatch && overridePrompt && payload?.id) {
      if (payload.existing) return { error: '터미널 입력을 확인하지 못했습니다.' };
      const error = await hub.terms.get(payload.id)?._projectDispatchResult;
      if (error) return { error };
    }
    return payload;
  };

  hub.startProjectMergeSession = async (project, queue, result) => {
    const harnessState = hub.projectHarness?.get?.();
    const selected = require('./project-execution-settings').mergeTarget(project, harnessState);
    const mergeHarness = buildTaskHarnessPrompt(project, { role: 'merge' }, null, harnessState);
    const { agent, model, effort, account: rawAccount } = selected;
    if (!['claude', 'codex', 'agy', 'cursor'].includes(agent)) return { error: '지정된 충돌 해결 실행기를 확인하세요.' };
    let launchAccount = null;
    if (rawAccount && !/^(__cli__:|default$|agy-cli$)/.test(String(rawAccount))) {
      try { launchAccount = hub.projectAccounts.resolve(agent, String(rawAccount)); }
      catch (e) { if (String(rawAccount) !== 'auto-codex') return { error: e.message }; }
    }
    if (launchAccount?.switchAgySwap) {
      try { await hub.ensureAgySwap(launchAccount); }
      catch (e) { return { error: `Antigravity 계정 전환 실패: ${e.message}` }; }
    } else if (agent === 'agy' && !launchAccount?.account && hub.agySwap.available()) {
      const activeSwap = (hub.agySwap.getFast().accounts || []).find((a) => a.active);
      if (activeSwap) {
        launchAccount = { ...launchAccount, account: { id: activeSwap.id, label: activeSwap.name ? `${activeSwap.name} (${activeSwap.email})` : activeSwap.email, kind: 'agy', email: activeSwap.email } };
      }
    }
    let cmd, args = [];
    if (agent === 'claude') {
      cmd = 'claude.exe';
      args = ['--session-id', crypto.randomUUID(), '--dangerously-skip-permissions', ...cliModelEffortArgs('claude', model, effort)];
    } else if (agent === 'codex') {
      ({ cmd, args } = hub.codexLaunch(['-c', `shell_environment_policy.set.HUB_PROJECT_RUN_ID="${crypto.randomUUID()}"`, '--dangerously-bypass-approvals-and-sandbox', ...cliModelEffortArgs('codex', model, effort)]));
    } else if (agent === 'agy') {
      cmd = hub.agyExe();
      args = ['--dangerously-skip-permissions', ...cliModelEffortArgs('agy', model, effort)];
    } else {
      const ca = [config.cursorAgent, path.join(os.homedir(), 'AppData', 'Local', 'cursor-agent', 'cursor-agent.cmd')].find((f) => f && fs.existsSync(f)) || 'cursor-agent.cmd';
      cmd = 'cmd.exe';
      args = ['/c', ca];
    }
    const taskIds = queue.map((t) => t.id);
    const tip = result?.tip || '';
    const projectMerge = { projectId: project.id, runId: queue[0]?.mergeRun?.id || tip || crypto.randomUUID(), taskIds, tip, ref: result?.ref || '' };
    const t = hub.createTerm({
      cwd: project.cwd, cmd, args, title: `[병합] ${project.name}`, ...launchAccount, model, effort, agent, projectMerge,
    });
    const spawn = await t.spawnResult;
    if (spawn?.error || !spawn) {
      hub.terms.delete(t.id);
      return { error: spawn?.error ? '병합 세션 CLI를 시작하지 못했습니다.' : '터미널 호스트의 응답이 없습니다.' };
    }
    const latest = projects.list().find((p) => p.id === project.id);
    if (latest && !latest.termIds.includes(t.id)) {
      projects.save({ ...latest, termIds: [...latest.termIds, t.id] });
    }
    overviewStale();

    const taskLines = queue.map((item) => `- ${item.title} (${item.id.slice(0, 8)})${item.mergeCommit ? ` [commit: ${item.mergeCommit.slice(0, 8)}]` : ''}${item.worktreePath ? ` [worktree: ${item.worktreePath}]` : ''}`).join('\n');
    const rawPrompt = tip ? [
      `프로젝트 병합 최종 검증 세션: ${project.name}`,
      `대상 브랜치(${project.cwd})에 1차 자동 병합(${tip.slice(0, 8)})이 반영되었습니다.`,
      '포함된 작업:',
      taskLines,
      '',
      '현재 폴더에서 아래 사항을 확인하고 마무리하세요:',
      '1. `git status` 및 `git log -n 3 --oneline`으로 병합 커밋이 대상 브랜치에 정상 반영되었는지 확인합니다.',
      '2. 만약 `hub: auto-stash before target merge` 스태시가 남아 있다면(`git stash list`), 충돌 여부를 확인해 안전하게 복원·정리합니다.',
      '3. 프로젝트의 핵심 테스트/빌드 검증을 실행해 최종 병합 상태에 이상이 없는지 확인합니다.',
      '4. 확인이 끝나면 검증 결과를 간략히 요약하고 작업을 마칩니다.',
      mergeHarness,
    ].join('\n') : [
      `프로젝트 통합 · 병합 에이전트 세션: ${project.name}`,
      `대상 브랜치(${project.cwd})에 아래 검토 완료 작업들을 직접 병합하고 검증해 주세요.`,
      '포함된 작업:',
      taskLines,
      ...(result?.error ? ['', '이전 자동 통합 단계 실패 원인:', String(result.error).slice(-1200)] : []),
      '',
      '현재 폴더에서 아래 순서로 작업을 완료하세요:',
      '1. 각 작업의 커밋(`commit`)을 대상 브랜치에 `git merge --no-ff`로 병합하고, 충돌이 있으면 양쪽 의도를 보존하며 해결합니다.',
      '2. 만약 `hub: auto-stash before target merge` 스태시가 남아 있다면(`git stash list`), 충돌 여부를 확인해 안전하게 복원·정리합니다.',
      '3. 프로젝트의 테스트(`npm test` 등)를 실행해 실패하는 항목이 있으면 원인을 수정하고 모두 통과시킵니다.',
      '4. `git status` 및 `git log -n 5 --oneline`을 확인해 최종 병합 결과를 요약하고 마칩니다.',
      mergeHarness,
    ].join('\n');

    t._projectDispatchPending = true;
    (async () => {
      if (!await waitForProjectStartup(hub, t)) return;
      const cli = hub.agentOf(t) || agent;
      const dispatchedAt = Date.now();
      t.meta.projectDelivery = { at: dispatchedAt, digest: fingerprint(rawPrompt) };
      await hub.ptyPost?.(t.id, '/meta', { id: t.id, meta: { projectDelivery: t.meta.projectDelivery } });
      t._projectBusySeen = await dispatchTerminalPrompt(hub, t, rawPrompt, { cli });
      t._projectDispatchedAt = dispatchedAt;
    })().catch((e) => {
      if (deliveryError(e.message) && projectDeliveryResult(hub, t)) {
        t._projectBusySeen = true;
        t._projectDispatchedAt = t.meta.projectDelivery.at;
        return;
      }
      const curP = projects.list().find((p) => p.id === project.id);
      if (curP) {
        projects.save({
          ...curP,
          tasks: curP.tasks.map((x) => taskIds.includes(x.id) && x.stage === 'merge' && x.reviewStatus === 'merge-session'
            ? { ...x, reviewStatus: 'merge-blocked', reviewPaused: true, reviewNote: `병합 세션 전달 실패: ${e.message || String(e)}` } : x),
        });
        overviewStale();
      }
    }).finally(() => { t._projectDispatchPending = false; });

    return { id: t.id };
  };

  const LEGACY_SLASH_SNIPPETS_FILE = path.join(baseDir || __dirname, 'data', 'slash-snippets.json');
  const slashSnippetsFile = () => path.join(hub.getVaultDir?.() || path.resolve(baseDir || __dirname, '..', 'vault'), 'slash-snippets.json');
  const archiveFile = path.join(baseDir || __dirname, 'data', 'session-archive.json');
  const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');
  const archived = new Set(readJsonSafe(archiveFile, []));
  const archiveAge = 14 * 24 * 60 * 60 * 1000;
  const directHistory = require('./direct-call-history').createDirectCallHistory(baseDir || __dirname, () => hub._sidechatJobs || new Map());
  const directKeys = (sid, termId) => [
    validSessionId(sid) ? sid : '',
    /^\d+$/.test(String(termId || '')) ? `term:${termId}` : '',
  ].filter(Boolean);
  function readSlashSnippets() {
    try {
      const file = slashSnippetsFile();
      const raw = JSON.parse(fs.readFileSync(fs.existsSync(file) ? file : LEGACY_SLASH_SNIPPETS_FILE, 'utf8'));
      return Array.isArray(raw) ? raw.filter((s) => s && typeof s.name === 'string' && typeof s.prompt === 'string') : [];
    } catch {
      return [];
    }
  }
  function writeSlashSnippets(list) {
    writeJsonAtomic(slashSnippetsFile(), list);
  }

  async function readSessionGitSummary(cwd, wantDiff = false) {
    if (!cwd || !fs.existsSync(cwd)) return { ok: true, isGit: false };
    let repoRoot = '';
    try {
      const { stdout } = await execFileAsync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true, timeout: 2500 });
      repoRoot = stdout.trim();
    } catch {
      return { ok: true, isGit: false };
    }
    try {
      const runGit = (args, opts = {}) => execFileAsync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', windowsHide: true, timeout: 3000, ...opts })
        .then((r) => r.stdout);
      const [statusOut, numstat, diffText] = await Promise.all([
        runGit(['status', '--porcelain']),
        runGit(['diff', '--numstat', 'HEAD']).catch(() => ''),
        wantDiff ? runGit(['diff', 'HEAD'], { timeout: 4000, maxBuffer: 512 * 1024 }).then((s) => s.slice(0, 40000)).catch(() => '') : Promise.resolve(''),
      ]);
      const statusLines = statusOut.split(/\r?\n/).filter(Boolean);
      let insertions = 0, deletions = 0;
      for (const line of numstat.split(/\r?\n/)) {
        const m = /^(\d+)\t(\d+)\t/.exec(line);
        if (m) { insertions += Number(m[1]); deletions += Number(m[2]); }
      }
      return {
        ok: true,
        isGit: true,
        repoRoot,
        filesCount: statusLines.length,
        insertions,
        deletions,
        ...(wantDiff ? { statusLines: statusLines.slice(0, 80), diffText } : {}),
      };
    } catch {
      return { ok: true, isGit: false };
    }
  }

  function createBranchCheckpointWorktree(cwd) {
    if (!cwd || !fs.existsSync(cwd)) throw new Error('작업 폴더를 찾을 수 없습니다.');
    let repoRoot = '';
    try {
      repoRoot = execFileSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true }).trim();
    } catch {
      throw new Error('Git 저장소 폴더에서만 파일 스냅샷 워크트리를 만들 수 있습니다.');
    }
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const short = crypto.randomBytes(3).toString('hex');
    const branchName = `hub-branch-${stamp}-${short}`;
    const wtRoot = path.join(repoRoot, '.hub-worktrees', branchName);
    fs.mkdirSync(path.dirname(wtRoot), { recursive: true });
    execFileSync('git', ['-C', repoRoot, 'worktree', 'add', '-b', branchName, wtRoot, 'HEAD'], { encoding: 'utf8', windowsHide: true });
    try {
      const stashSha = execFileSync('git', ['-C', repoRoot, 'stash', 'create'], { encoding: 'utf8', windowsHide: true }).trim();
      if (stashSha) {
        execFileSync('git', ['-C', wtRoot, 'stash', 'apply', stashSha], { encoding: 'utf8', windowsHide: true });
      }
    } catch {}
    const rel = path.relative(path.resolve(repoRoot), path.resolve(cwd));
    const branchCwd = rel && !rel.startsWith('..') ? path.join(wtRoot, rel) : wtRoot;
    return { wtRoot, branchCwd: fs.existsSync(branchCwd) ? branchCwd : wtRoot };
  }

  async function handleForkOrEdit(p, req, res, body, send) {
    const b = await body(req);
    const id = String(b.id || '').trim();
    if (!validSessionId(id)) return send(res, 400, { error: '대화 ID가 올바르지 않습니다.' });
    const d = index.get(id);
    if (d?.file) await index.updateFile(d.file);
    const fallback = !d ? transcript(id, 500) : null;
    const sourceFile = d?.file || fallback?.file || null;
    const sourceAgent = d?.agent || (sourceFile ? 'claude' : '');
    const messages = d?.msgs || fallback?.messages || [];
    if (!messages.length) return send(res, 404, { error: '대화 기록을 찾을 수 없습니다.' });

    const atIndex = Math.max(0, Math.min(messages.length - 1, Number(b.atIndex ?? (messages.length - 1))));
    const cwd = b.cwd || d?.cwd || os.homedir();
    const liveSourceTerm = [...hub.terms.values()].find((x) => x && hub.termSessionId(x) === id);
    const customSourceTitle = String(
      conversationBranches.getTitle(id)
      || liveSourceTerm?.meta?.customTitle
      || (liveSourceTerm?.title && liveSourceTerm.title !== d?.title ? liveSourceTerm.title : '')
      || ''
    ).trim();
    const sourceTitle = customSourceTitle || sessionDisplayTitle(id, d) || fallback?.title || d?.firstPrompt?.split('\n')[0]?.slice(0, 60) || id.slice(0, 8);
    const isEdit = p === '/api/transcript/edit';
    const mode = isEdit ? String(b.mode || 'fork-edit') : 'fork';
    const newText = String(b.text || b.prompt || '').trim();
    if (isEdit && !newText) return send(res, 400, { error: '수정할 내용을 입력하세요.' });

    if (mode === 'save') {
      if (sourceAgent === 'claude' && sourceFile) {
        try { editClaudeJsonlAt({ sourceFile, sessionId: id, atIndex, newText, mode: 'save', backupDir: branchBackupDir }); index.docs.delete(id); await index.updateFile(sourceFile); }
        catch (e) { return send(res, 400, { error: e.message }); }
      } else if (sourceAgent === 'codex' && sourceFile) {
        try { editCodexJsonlAt({ sourceFile, sessionId: id, atIndex, newText, backupDir: branchBackupDir }); index.docs.delete(id); await index.updateFile(sourceFile); }
        catch (e) { return send(res, 400, { error: e.message }); }
      } else conversationBranches.setMsgEdit(id, atIndex, newText);
      overviewStale();
      return send(res, 200, { ok: true, mode: 'save' });
    }

    const targetAgent = ['claude', 'codex', 'agy'].includes(b.targetAgent) ? b.targetAgent : (sourceAgent || 'claude');
    const execution = hub.workspaceExecution;
    const folderSource = execution?.native(nativeFolderKey(sourceAgent, id));
    const branchPlan = (agent, resumeId) => execution?.plan({ source: folderSource, cwd: b.cwd,
      matchCwd: !!b.cwd, resumeKey: nativeFolderKey(agent, resumeId) });
    const inherited = await branchPlan(targetAgent);
    let launchAccount;
    try { launchAccount = hub.projectAccounts.resolve(targetAgent, String(b.account || '')); }
    catch (e) { return send(res, 400, { error: e.message }); }
    if (launchAccount?.switchAgySwap) {
      try { await hub.ensureAgySwap(launchAccount); } catch (e) { return send(res, 502, { error: `Antigravity 계정 전환 실패: ${e.message}` }); }
    } else if (targetAgent === 'agy' && !launchAccount?.account && hub.agySwap.available()) {
      const activeSwap = (hub.agySwap.getFast().accounts || []).find((a) => a.active);
      if (activeSwap) launchAccount = { ...launchAccount, account: { id: activeSwap.id, label: activeSwap.name ? `${activeSwap.name} (${activeSwap.email})` : activeSwap.email, kind: 'agy', email: activeSwap.email } };
    }

    const reqME = cleanModelEffort(b.model, b.effort);
    accountPrefs.save({ account: launchAccount?.account?.id || b.account || '', agent: targetAgent, model: reqME.model, effort: reqME.effort });
    const sourceGroupKeys = () => [`sid:${id}`, ...[...hub.terms.values()]
      .filter(t => hub.termSessionId(t) === id).map(t => `term:${t.id}`)];
    const launchAndDeliver = async ({ agent, resumeId, forkId, title, promptToSend, extraEnv = {}, targetCwd = cwd }) => {
      const workspaceLaunch = await branchPlan(agent, resumeId);
      if (!!workspaceLaunch !== !!inherited) throw new WorkspaceError(409, 'REVISION_CONFLICT', 'Folder settings changed during launch');
      let cmd, args = [];
      if (agent === 'codex') {
        ({ cmd, args } = hub.codexLaunch([
          ...(!workspaceLaunch ? ['--dangerously-bypass-approvals-and-sandbox'] : []),
          ...cliModelEffortArgs('codex', reqME.model, reqME.effort),
          ...(forkId ? ['fork', forkId] : resumeId ? ['resume', resumeId] : []),
        ]));
      } else if (agent === 'agy') {
        cmd = hub.agyExe();
        if (resumeId) args.push('--conversation', resumeId);
        args.push(...(!workspaceLaunch ? ['--dangerously-skip-permissions'] : []), ...cliModelEffortArgs('agy', reqME.model, reqME.effort));
      } else {
        cmd = 'claude.exe';
        if (resumeId) args.push('--resume', resumeId);
        args.push(...(!workspaceLaunch ? ['--dangerously-skip-permissions'] : []), ...cliModelEffortArgs('claude', reqME.model, reqME.effort));
      }
      const term = hub.createTerm({ cwd: targetCwd, cmd, args, env: { ...(launchAccount?.env || {}), ...extraEnv }, title, account: launchAccount?.account || null, model: reqME.model, effort: reqME.effort, workspaceLaunch, workspaceCli: agent, trustStartupHooks: true });
      const spawned = await term.spawnResult;
      if (spawned?.error || !spawned) {
        hub.terms.delete(term.id);
        throw new Error(spawned?.error ? '분기 터미널 CLI를 시작하지 못했습니다. 설치 경로를 확인하세요.' : '터미널 호스트의 응답이 없습니다. 상태를 확인하세요.');
      }
      const groups = hub.loadSessionGroups?.();
      const groupId = groups && sourceGroupKeys().map(key => groups.assignments[key]).find(Boolean);
      if (groupId) {
        groups.assignments[`term:${term.id}`] = groupId;
        if (resumeId && resumeId !== id) groups.assignments[`sid:${resumeId}`] = groupId;
        hub.saveSessionGroups(groups);
      }
      const startup = term.startupResult || autoConfirmBranchStartupPrompts(hub, term);
      if (promptToSend && agent === 'codex') {
        if (term.exited !== null) throw new Error('CLI를 시작하지 못했습니다. 설치 경로를 확인하세요.');
        await startup.catch(() => {});
        await queuedChat.enqueue(term, promptToSend, prepareProjectPrompt(baseDir, promptToSend, term.meta?.cmd, true));
      } else if (promptToSend) {
        (async () => {
          await waitForTerminalInput(hub, term, 45000);
          const smart = resumeId === id && hub.chatProgress?.prepare(term,promptToSend,agent);
          try {
            await dispatchTerminalPrompt(hub, term, smart?.text || promptToSend, { cli: agent });
            smart?.state?.('running');
          } catch (error) { smart?.state?.('failed'); throw error; }
        })().catch((error) => console.error('[transcript] follow-up:', error.message));
      } else {
        startup.catch(() => {});
      }
      return term;
    };

    if (mode === 'rewind-edit') {
      if (sourceAgent !== 'claude' || !sourceFile) return send(res, 400, { error: '원본 되감기 재실행은 Claude 로컬 대화 기록에서만 지원됩니다. (대신 분기해서 재실행을 사용하세요)' });
      const live = liveSessions().find((s) => s.sessionId === id);
      if (live) {
        const cons = (await hub.helperCall({ op: 'list' })).consoles || [];
        const pidSet = new Set(cons.find((c) => c.pids.includes(live.pid))?.pids || []);
        const openTerm = [...hub.terms.values()].find((x) => x.exited === null && x.pid && pidSet.has(x.pid));
        if (!openTerm) return send(res, 409, { error: `이 세션이 외부 창(pid ${live.pid})에서 실행 중입니다. 먼저 닫거나 분기 재실행을 사용하세요.` });
        if (inherited) await execution.guardTerm(openTerm);
        const control = async (data) => {
          const result = await openTerm.proc.write(data);
          if (result?.guardError) throw result.guardError;
        };
        await control('\x1b'); await hub.sleep(400); await control('/exit'); await hub.sleep(hub.SUBMIT_DELAY); await control('\r');
        if (!(await hub.waitFor(() => openTerm.exited !== null, 5000))) try { openTerm.proc.kill(); } catch {}
        hub.forgetTerm(openTerm);
      }
      try {
        editClaudeJsonlAt({ sourceFile, sessionId: id, atIndex, newText, mode: 'rewind', backupDir: branchBackupDir });
        conversationBranches.clearMsgEditsFrom(id, atIndex);
        index.docs.delete(id);
        await index.updateFile(sourceFile);
      } catch (e) { return send(res, 400, { error: e.message }); }
      const term = await launchAndDeliver({ agent: 'claude', resumeId: id, title: `${sourceTitle.slice(0, 28)} (되감기)`, promptToSend: newText });
      overviewStale();
      return send(res, 200, { ok: true, mode: 'rewind-edit', term: hub.termInfo(term), childSessionId: id });
    }

    let branchCwd = cwd;
    let isolatedWorktree = '';
    if (b.isolateFiles) {
      try {
        const snap = createBranchCheckpointWorktree(cwd);
        branchCwd = snap.branchCwd;
        isolatedWorktree = snap.wtRoot;
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }

    const inclusive = !isEdit;
    const anchorText = String(messages[atIndex]?.text || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    const baseSourceLabel = String(sourceTitle).replace(/^\(분기\)\s*/, '').trim() || sourceTitle;
    const branchTitle = customSourceTitle
      ? `(분기) ${baseSourceLabel.slice(0, 32)}`
      : (isEdit && newText ? `(분기) ${newText.replace(/\s+/g, ' ').trim().slice(0, 36)}` : `(분기) ${baseSourceLabel.slice(0, 32)}`);
    if (sourceAgent === 'claude' && targetAgent === 'claude' && sourceFile) {
      let forked;
      try { forked = forkClaudeJsonlAt({ sourceFile, cutIndex: atIndex, inclusive, title: branchTitle }); conversationBranches.setTitle(forked.newSessionId, branchTitle); await index.updateFile(forked.file); }
      catch (e) { return send(res, 400, { error: e.message }); }
      const term = await launchAndDeliver({ agent: 'claude', resumeId: forked.newSessionId, title: branchTitle, promptToSend: newText, targetCwd: branchCwd });
      const branch = conversationBranches.addBranch({ parentSessionId: id, childSessionId: forked.newSessionId, termId: term.id, sourceAgent, targetAgent, mode, atIndex, branchTitle, anchorText, editedText: isEdit ? newText.slice(0, 500) : '', native: true, ...(isolatedWorktree ? { worktreeDir: isolatedWorktree } : {}) });
      overviewStale();
      return send(res, 200, { ok: true, mode, native: true, isolatedWorktree, term: hub.termInfo(term), branch, childSessionId: forked.newSessionId });
    }

    if (sourceAgent === 'codex' && targetAgent === 'codex') {
      const defaultCodexHome = path.join(os.homedir(), '.codex');
      const sourceCodexHome = inferCodexHomeFromFile?.(sourceFile) || defaultCodexHome;
      const targetCodexHome = launchAccount?.env?.CODEX_HOME || sourceCodexHome;
      const sameCodexHome = path.resolve(sourceCodexHome).toLowerCase() === path.resolve(targetCodexHome).toLowerCase();
      const extraEnv = targetCodexHome ? { CODEX_HOME: targetCodexHome } : {};
      // At the latest message in the same CODEX_HOME, use Codex CLI's native `codex fork <id>` (supports paginated history too).
      if (inclusive && atIndex >= messages.length - 1 && sameCodexHome && !isolatedWorktree) {
        const term = await launchAndDeliver({ agent: 'codex', forkId: id, title: branchTitle, promptToSend: newText, extraEnv, targetCwd: branchCwd });
        const branch = conversationBranches.addBranch({ parentSessionId: id, childSessionId: null, termId: term.id, sourceAgent, targetAgent, mode, atIndex, branchTitle, anchorText, editedText: '', native: true });
        overviewStale();
        return send(res, 200, { ok: true, mode, native: true, term: hub.termInfo(term), branch, childSessionId: null });
      }
      if (sourceFile && forkCodexJsonlAt) {
        let forked;
        try {
          forked = forkCodexJsonlAt({ sourceFile, codexHome: targetCodexHome, cutIndex: atIndex, inclusive, cwd: branchCwd, title: branchTitle });
          conversationBranches.setTitle(forked.newSessionId, branchTitle);
          await index.updateFile(forked.file);
        } catch (e) {
          return send(res, 400, { error: e.message });
        }
        const term = await launchAndDeliver({ agent: 'codex', resumeId: forked.newSessionId, title: branchTitle, promptToSend: newText, extraEnv, targetCwd: branchCwd });
        const branch = conversationBranches.addBranch({ parentSessionId: id, childSessionId: forked.newSessionId, termId: term.id, sourceAgent, targetAgent, mode, atIndex, branchTitle, anchorText, editedText: isEdit ? newText.slice(0, 500) : '', native: true, ...(isolatedWorktree ? { worktreeDir: isolatedWorktree } : {}) });
        overviewStale();
        return send(res, 200, { ok: true, mode, native: true, isolatedWorktree, term: hub.termInfo(term), branch, childSessionId: forked.newSessionId });
      }
    }

    const { instruction } = writeBranchContextFile({
      uploadsDir: path.join(baseDir, 'uploads'), sourceSessionId: id, sourceTitle, sourceAgent: sourceAgent || 'claude', targetAgent, cwd: branchCwd, messages, atIndex, inclusive, editedText: isEdit ? newText : '', followUp: !isEdit ? newText : '',
    });
    const term = await launchAndDeliver({ agent: targetAgent, resumeId: null, title: branchTitle, promptToSend: instruction, targetCwd: branchCwd });
    const branch = conversationBranches.addBranch({ parentSessionId: id, childSessionId: null, termId: term.id, sourceAgent: sourceAgent || 'claude', targetAgent, mode, atIndex, branchTitle, anchorText, editedText: isEdit ? newText.slice(0, 500) : '', native: false, ...(isolatedWorktree ? { worktreeDir: isolatedWorktree } : {}) });
    overviewStale();
    return send(res, 200, { ok: true, mode, native: false, isolatedWorktree, term: hub.termInfo(term), branch, childSessionId: null });
  }

  const consoleSubmissions = new Set();
  const consoleLastSubmission = new Map();

  async function handleSessionRoutes(p, url, req, res, body, send, authed) {
    if (!authed(req, url)) { send(res, 401, { error: 'bad token' }); return true; }

    if (p === '/api/slash-commands' && req.method === 'GET') {
      const { agent, termId, sid } = Object.fromEntries(url.searchParams);
      if (!['claude', 'codex', 'agy'].includes(agent)
          || (termId && !/^\d+$/.test(termId)) || (sid && !validSessionId(sid))) {
        send(res, 400, { error: 'Invalid CLI or session' });
        return true;
      }
      const term = termId ? hub.terms.get(termId) : null;
      const doc = sid && !projects.hidden().has(sid) ? index.get(sid) : null;
      const env = hub.agentOf?.(term || {}) === agent ? term?.meta?.envFlags : null;
      const configHome = agent === 'codex'
        ? env?.CODEX_HOME || (doc?.agent === agent && inferCodexHomeFromFile?.(doc.file)) || process.env.CODEX_HOME
        : agent === 'claude' ? env?.CLAUDE_CONFIG_DIR || process.env.CLAUDE_CONFIG_DIR : undefined;
      const excludedSkills = hub.unifiedVault?.slashSkillExclusions?.(agent);
      const discovered = await discoverSlashCommands({ agent, configHome, cwd: term?.cwd || doc?.cwd, excludedSkills });
      const snippets = readSlashSnippets().map((s) => ({
        command: '/' + s.name,
        description: s.title || s.prompt.slice(0, 60),
        snippet: s.prompt,
        takesArgs: false,
        customSnippet: true,
      }));
      send(res, 200, { commands: [...discovered, ...snippets] });
      return true;
    }

    if (p === '/api/slash-snippets') {
      if (req.method === 'GET') {
        send(res, 200, { ok: true, snippets: readSlashSnippets() });
        return true;
      }
      if (req.method === 'POST') {
        const b = await body(req);
        const list = readSlashSnippets();
        const rawName = String(b.name || '').trim().replace(/^\/+/, '');
        if (!/^[\p{L}\p{N}_.-]{1,40}$/u.test(rawName)) {
          send(res, 400, { ok: false, error: '스니펫 명령어 이름은 공백 없이 1~40자로 입력하세요.' });
          return true;
        }
        const key = rawName.toLowerCase();
        if (b.action === 'delete') {
          const next = list.filter((s) => s.name.toLowerCase() !== key);
          writeSlashSnippets(next);
          send(res, 200, { ok: true, snippets: next });
          return true;
        }
        const prompt = String(b.prompt || '').trim().slice(0, 8000);
        const title = String(b.title || '').trim().slice(0, 80);
        if (!prompt) {
          send(res, 400, { ok: false, error: '스니펫 프롬프트 내용을 입력하세요.' });
          return true;
        }
        const entry = { name: rawName, title, prompt, updatedAt: Date.now() };
        const idx = list.findIndex((s) => s.name.toLowerCase() === key);
        if (idx >= 0) list[idx] = entry;
        else list.push(entry);
        writeSlashSnippets(list);
        send(res, 200, { ok: true, snippets: list });
        return true;
      }
    }

    if (p === '/api/session/edit-overlaps' && req.method === 'GET') {
      const cwd = url.searchParams.get('cwd');
      const root = url.searchParams.get('root') || cwd;
      const agents = [...hub.terms.values()].filter(t => t.exited === null && !t.restoring &&
        !t.meta?.hibernation && !t.meta?.remoteRun && hub.agentOf(t));
      const overlaps = await editOverlaps(hub, agents.concat(liveSessions()), cwd, root);
      send(res, 200, { ok: true, overlaps });
      return true;
    }

    if (p === '/api/session/git-summary' && req.method === 'GET') {
      const targetCwd = String(url.searchParams.get('cwd') || '').trim();
      const wantDiff = url.searchParams.get('diff') === '1';
      send(res, 200, await readSessionGitSummary(targetCwd, wantDiff));
      return true;
    }

    if (p === '/api/ui-prefs' && req.method === 'GET') {
      send(res, 200, { ok: true, prefs: loadUiPrefs() });
      return true;
    }
    if (p === '/api/ui-prefs' && req.method === 'POST') {
      const b = await body(req);
      const prefs = saveUiPrefs(b);
      send(res, 200, { ok: true, prefs });
      return true;
    }

    if (p === '/api/workspace/rules' && (req.method === 'GET' || req.method === 'POST')) {
      const RULE_FILES = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.cursorrules'];
      const isAllowedRuleRel = (rel) => {
        const norm = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!norm || norm.includes('..')) return false;
        if (RULE_FILES.includes(norm)) return true;
        return /^\.cursor\/rules\/[A-Za-z0-9._-]+\.(?:md|mdc)$/i.test(norm);
      };
      const reqBody = req.method === 'POST' ? await body(req) : null;
      const rawCwd = req.method === 'POST' ? String(reqBody?.cwd || '') : String(url.searchParams.get('cwd') || '');
      const cwd = rawCwd && path.isAbsolute(rawCwd) && fs.existsSync(rawCwd) ? path.resolve(rawCwd) : '';
      if (!cwd) { send(res, 400, { error: '유효한 작업 폴더(cwd)가 필요합니다.' }); return true; }
      if (req.method === 'GET') {
        const found = [];
        for (const rel of RULE_FILES) {
          const full = path.resolve(cwd, rel);
          if (!full.startsWith(cwd + path.sep)) continue;
          try {
            const st = fs.statSync(full);
            if (!st.isFile() || st.size > 512 * 1024) continue;
            found.push({ path: rel, exists: true, size: st.size, mtimeMs: Math.trunc(st.mtimeMs), content: fs.readFileSync(full, 'utf8') });
          } catch {}
        }
        const rulesDir = path.join(cwd, '.cursor', 'rules');
        try {
          for (const name of fs.readdirSync(rulesDir)) {
            const rel = `.cursor/rules/${name}`;
            if (!isAllowedRuleRel(rel)) continue;
            const full = path.resolve(cwd, rel);
            try {
              const st = fs.statSync(full);
              if (!st.isFile() || st.size > 512 * 1024) continue;
              found.push({ path: rel, exists: true, size: st.size, mtimeMs: Math.trunc(st.mtimeMs), content: fs.readFileSync(full, 'utf8') });
            } catch {}
          }
        } catch {}
        send(res, 200, { ok: true, cwd, files: found, available: RULE_FILES });
        return true;
      }
      const rel = String(reqBody?.path || '').replace(/\\/g, '/');
      if (!isAllowedRuleRel(rel)) { send(res, 400, { error: '허용되지 않은 규칙 파일 경로입니다.' }); return true; }
      const content = typeof reqBody?.content === 'string' ? reqBody.content : null;
      if (content === null || Buffer.byteLength(content, 'utf8') > 512 * 1024) {
        send(res, 400, { error: '내용이 올바르지 않거나 512KB를 초과합니다.' });
        return true;
      }
      const full = path.resolve(cwd, rel);
      if (!full.startsWith(cwd + path.sep)) { send(res, 403, { error: '작업 폴더 밖에는 저장할 수 없습니다.' }); return true; }
      fs.mkdirSync(path.dirname(full), { recursive: true });
      const tmp = `${full}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, content, 'utf8');
      fs.renameSync(tmp, full);
      send(res, 200, { ok: true, cwd, path: rel, size: Buffer.byteLength(content, 'utf8') });
      return true;
    }

    if (p === '/api/term/seen' && req.method === 'POST') {
      const b = await body(req);
      const seenMap = loadTermSeen();
      const now = Date.now();
      let changed = false;
      if (b?.all === true) {
        const at = Math.max(now, Number(b?.at) || now);
        for (const t of hub.terms.values()) {
          if (t.exited !== null) continue;
          const stamp = Math.max(at, Number(t.turnEndedAt || t.lastOutputAt || 0) + 1);
          const tk = `term:${t.id}`;
          if (stamp > (seenMap.get(tk) || 0)) { seenMap.set(tk, stamp); changed = true; }
          const sid = parentSession(hub, t);
          if (sid && validSessionId(sid)) {
            const sk = `sid:${sid}`;
            if (stamp > (seenMap.get(sk) || 0)) { seenMap.set(sk, stamp); changed = true; }
          }
        }
        if (changed) { saveTermSeen(seenMap); overviewStale(); }
        send(res, 200, { ok: true, all: true, seenAt: at });
        return true;
      }
      const id = b?.id != null ? String(b.id).trim() : '';
      const sid = typeof b?.sessionId === 'string' ? b.sessionId.trim() : '';
      const at = Number(b?.at) || now;
      if (!id && !sid) { send(res, 400, { error: 'id or sessionId required' }); return true; }
      if (id && /^\d+$/.test(id)) {
        const k = `term:${id}`;
        if (at > (seenMap.get(k) || 0)) { seenMap.set(k, at); changed = true; }
      }
      if (sid && validSessionId(sid)) {
        const k = `sid:${sid}`;
        if (at > (seenMap.get(k) || 0)) { seenMap.set(k, at); changed = true; }
      }
      if (changed) { saveTermSeen(seenMap); overviewStale(); }
      send(res, 200, { ok: true, seenAt: at });
      return true;
    }

    if (p === '/api/overview') {
      const overview = await overviewSnapshot();
      const terms = await folderList(overview.terms, req, (item) => `term:${item.id}`);
      const nowMs = Date.now();
      const subCache = hub._overviewSubagentCache ||= new Map();
      const seenMap = loadTermSeen();
      for (const item of terms) {
        if (item.exited !== null || !['claude', 'codex', 'agy'].includes(item.agent)) continue;
        const doneAt = Number(item.turnEndedAt || (item.status === 'idle' ? item.lastOutputAt : 0) || 0);
        const seenAt = Math.max(
          seenMap.get(`term:${item.id}`) || 0,
          item.sessionId ? (seenMap.get(`sid:${item.sessionId}`) || 0) : 0,
          Number(item.startedAt || 0),
        );
        const interrupted = !!(item.turnStoppedAt || (item.turnAborted && (!item.turnEndedAt || item.turnEndedAt >= (item.lastInputAt || 0))));
        item.seenAt = seenAt;
        item.unreadDone = Boolean(
          item.status !== 'busy' && !item.needsInput && !item.startupBlock && !interrupted
          && Number(item.lastInputAt || 0) > 0 && doneAt > Number(item.lastInputAt || 0) && doneAt > seenAt
        );
        const c = subCache.get(String(item.id));
        if (c && nowMs - c.at < 2500) {
          if (c.val) item.subagents = c.val;
          continue;
        }
        let val = null;
        try {
          const res = listSubagents(hub, { termId: String(item.id) });
          const list = Array.isArray(res?.items) ? res.items : [];
          if (list.length) {
            const running = list.filter((x) => x.status === 'running').length;
            val = { running, total: list.length };
          }
        } catch {}
        subCache.set(String(item.id), { at: nowMs, val });
        if (val) item.subagents = val;
      }
      const live = await folderList(overview.live, req, listedFolderKey);
      const activeApiChats = await folderList(overview.activeApiChats, req, listedFolderKey);
      const structuredStates = Object.fromEntries(activeApiChats.filter(chat => Object.hasOwn(overview.structuredStates, chat.sessionId))
        .map(chat => [chat.sessionId, chat.status]));
      send(res, 200, { ...overview, terms, live, activeApiChats, structuredStates });
      return true;
    }
    if (req.method === 'GET' && (p === '/api/session/subagents' || p === '/api/session/subagent-detail')) {
      const params = Object.fromEntries(url.searchParams);
      const isDetail = p.endsWith('/subagent-detail');
      const synthetic = params.sessionId?.startsWith('term:');
      const termId = params.termId || (synthetic && params.sessionId.slice(5));
      if ((!termId && !params.sessionId) || (termId && !/^\d+$/.test(termId))
          || (synthetic && (!termId || params.sessionId !== `term:${termId}`))
          || (!synthetic && params.sessionId && !validSessionId(params.sessionId))
          || (isDetail && (!/^[\w.:-]{1,200}$/.test(params.id || '')
            || (params.id.startsWith('term:') && !/^term:\d+$/.test(params.id))))) {
        send(res, 400, { ok: false, error: '대화 ID가 올바르지 않습니다.' });
        return true;
      }
      const term = termId && hub.terms.get(termId);
      if ((termId && !term)
          || (params.sessionId && projects.hidden().has(params.sessionId))
          || (term && params.sessionId && !synthetic && parentSession(hub, term) !== params.sessionId)
          || (!term && params.sessionId && !index.get(params.sessionId) && !transcriptFile(hub, params.sessionId))) {
        send(res, 404, { ok: false, error: '대화 ID가 올바르지 않습니다.' });
      } else if (!isDetail) {
        send(res, 200, listSubagents(hub, params));
      } else {
        const detail = readSubagentDetail(hub, params);
        send(res, detail.ok ? 200 : detail.invalidPath ? 400 : 404, detail);
      }
      return true;
    }
    if (p === '/api/favorites' && req.method === 'POST') {
      const b = await body(req);
      const validKey = (k) => /^(sid:[\w-]{8,64}|term:\d{1,6}|proj:[\w-]{8,64})$/.test(String(k || ''));
      const keys = Array.isArray(b.keys) && b.keys.length ? b.keys.map(String) : [String(b.key || '')];
      if (!keys.every(validKey)) { send(res, 400, { error: 'bad key' }); return true; }
      // Expand term:<id> <-> sid:<sessionId> aliases so starring/unstarring never leaves ghost duplicates
      const drop = new Set(keys);
      let canonicalKey = keys[0];
      for (const k of keys) {
        if (k.startsWith('term:')) {
          const t = hub.terms.get(k.slice(5));
          const sid = t && hub.termSessionId?.(t);
          if (sid) {
            drop.add(`sid:${sid}`);
            if (b.on && canonicalKey === k) canonicalKey = `sid:${sid}`;
          }
        } else if (k.startsWith('sid:')) {
          const sid = k.slice(4);
          for (const t of hub.terms.values()) {
            if (hub.termSessionId?.(t) === sid) drop.add(`term:${t.id}`);
          }
        }
      }
      const favs = hub.loadFavs().filter((k) => !drop.has(k));
      if (b.on) favs.unshift(canonicalKey);
      fs.writeFileSync(hub.FAV_FILE, JSON.stringify(favs.slice(0, 50)));
      overviewStale();
      send(res, 200, { favs: hub.liveFavs() });
      return true;
    }
    if (p === '/api/session-groups/metrics' && req.method === 'GET') {
      try {
        const { getSessionGroupMetrics } = require('./session-group-metrics');
        const force = url.searchParams.get('force') === '1';
        const terms = [...hub.terms.values()].map((t) => {
          const info = hub.termInfo(t);
          if (!info.sessionId) {
            const sid = hub.termSessionId?.(t) || (info.codex ? hub.codexSessionOf?.(t) : null);
            if (sid) info.sessionId = sid;
          }
          return info;
        });
        const { readGpuServerStore, mergeGpuServers } = require('./gpu-server-store');
        const gpuServers = mergeGpuServers(config || {}, readGpuServerStore(hub.baseDir || __dirname));
        const data = await getSessionGroupMetrics({
          terms,
          sessionGroups: hub.loadSessionGroups(),
          gpuServers,
        }, { force });
        send(res, 200, { ok: true, ...data });
      } catch (e) {
        send(res, 500, { ok: false, error: e.message });
      }
      return true;
    }
    if (p === '/api/session-groups' && req.method === 'GET') {
      send(res, 200, { ok: true, sessionGroups: hub.loadSessionGroups() });
      return true;
    }
    if (p === '/api/session-groups' && req.method === 'POST') {
      const b = await body(req);
      const data = hub.loadSessionGroups();
      const action = String(b.action || '').trim();
      const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b'];
      const validSessionKey = (k) => /^(sid:[\w-]{4,120}|term:\d{1,8})$/.test(String(k || ''));
      if (action === 'create') {
        const name = String(b.name || '').trim().slice(0, 60);
        if (!name) { send(res, 400, { error: '그룹 이름을 입력하세요' }); return true; }
        const color = /^#[0-9a-fA-F]{6}$/.test(b.color || '') ? b.color : COLORS[data.groups.length % COLORS.length];
        const group = { id: `grp_${crypto.randomBytes(4).toString('hex')}`, name, color, createdAt: Date.now() };
        data.groups.push(group);
        const initKeys = Array.isArray(b.keys) ? b.keys.map(String).filter(validSessionKey) : [];
        for (const k of initKeys) data.assignments[k] = group.id;
        hub.saveSessionGroups(data);
        overviewStale();
        send(res, 200, { ok: true, group, sessionGroups: data });
        return true;
      }
      if (action === 'rename') {
        const id = String(b.id || '').trim();
        const grp = data.groups.find((g) => g.id === id);
        if (!grp) { send(res, 404, { error: '그룹을 찾을 수 없습니다' }); return true; }
        const name = String(b.name || '').trim().slice(0, 60);
        if (!name) { send(res, 400, { error: '그룹 이름을 입력하세요' }); return true; }
        grp.name = name;
        if (/^#[0-9a-fA-F]{6}$/.test(b.color || '')) grp.color = b.color;
        hub.saveSessionGroups(data);
        overviewStale();
        send(res, 200, { ok: true, group: grp, sessionGroups: data });
        return true;
      }
      if (action === 'toggle-hidden') {
        const id = String(b.id || '').trim();
        const grp = data.groups.find((g) => g.id === id);
        if (!grp) { send(res, 404, { error: '그룹을 찾을 수 없습니다' }); return true; }
        grp.hidden = typeof b.hidden === 'boolean' ? b.hidden : !grp.hidden;
        hub.saveSessionGroups(data);
        overviewStale();
        send(res, 200, { ok: true, group: grp, sessionGroups: data });
        return true;
      }
      if (action === 'set-resources') {
        const id = String(b.id || '').trim();
        const grp = data.groups.find((g) => g.id === id);
        if (!grp) { send(res, 404, { error: '그룹을 찾을 수 없습니다' }); return true; }
        const allowedRoles = new Set(['dataset', 'workspace', 'model', 'server', 'program', 'other']);
        grp.resources = (Array.isArray(b.resources) ? b.resources : [])
          .map((r, i) => ({
            id: String(r?.id || `gres-${Date.now().toString(36)}-${i}`).slice(0, 40),
            hostId: String(r?.hostId || 'local').trim().slice(0, 40) || 'local',
            role: allowedRoles.has(r?.role) ? r.role : 'dataset',
            path: String(r?.path || '').trim().slice(0, 260),
            note: String(r?.note || '').trim().slice(0, 140),
          }))
          .filter((r) => r.path || r.note || r.hostId !== 'local')
          .slice(0, 30);
        hub.saveSessionGroups(data);
        overviewStale();
        send(res, 200, { ok: true, group: grp, sessionGroups: data });
        return true;
      }
      if (action === 'delete') {
        const id = String(b.id || '').trim();
        const before = data.groups.length;
        data.groups = data.groups.filter((g) => g.id !== id);
        if (data.groups.length === before) { send(res, 404, { error: '그룹을 찾을 수 없습니다' }); return true; }
        for (const [k, v] of Object.entries(data.assignments)) {
          if (v === id) delete data.assignments[k];
        }
        if (data.groupOrders) delete data.groupOrders[id];
        hub.saveSessionGroups(data);
        overviewStale();
        send(res, 200, { ok: true, sessionGroups: data });
        return true;
      }
      if (action === 'reorder-groups') {
        const wanted = Array.isArray(b.order) ? b.order.map(String) : [];
        const byId = new Map(data.groups.map((g) => [g.id, g]));
        const next = [];
        const seen = new Set();
        for (const id of wanted) {
          const g = byId.get(id);
          if (g && !seen.has(id)) { next.push(g); seen.add(id); }
        }
        for (const g of data.groups) {
          if (!seen.has(g.id)) next.push(g);
        }
        data.groups = next;
        hub.saveSessionGroups(data);
        overviewStale();
        send(res, 200, { ok: true, sessionGroups: data });
        return true;
      }
      if (action === 'move-session') {
        const keys = (Array.isArray(b.keys) ? b.keys : [b.key]).map(String).filter(validSessionKey);
        if (!keys.length) { send(res, 400, { error: '대상 세션 키가 올바르지 않습니다' }); return true; }
        const hasGroupId = Object.prototype.hasOwnProperty.call(b, 'groupId');
        const groupId = hasGroupId ? String(b.groupId || '').trim() : null;
        if (groupId && !data.groups.some((g) => g.id === groupId)) {
          send(res, 404, { error: '그룹을 찾을 수 없습니다' });
          return true;
        }
        data.groupOrders = data.groupOrders && typeof data.groupOrders === 'object' ? data.groupOrders : {};
        const keySet = new Set(keys);
        if (hasGroupId) {
          for (const k of keys) {
            if (groupId) data.assignments[k] = groupId;
            else delete data.assignments[k];
          }
          // Remove moved keys from any other bucket's order
          const targetBucket = groupId || '_ungrouped';
          for (const [bk, arr] of Object.entries(data.groupOrders)) {
            if (bk !== targetBucket && Array.isArray(arr)) {
              data.groupOrders[bk] = arr.filter((k) => !keySet.has(k));
            }
          }
        }
        const bucket = hasGroupId ? (groupId || '_ungrouped') : (String(b.bucket || '').trim() || '_ungrouped');
        if (bucket === '_ungrouped' || data.groups.some((g) => g.id === bucket)) {
          if (Array.isArray(b.order) && b.order.length) {
            const seen = new Set();
            const cleanOrder = [];
            for (const item of b.order) {
              const s = String(item || '');
              if (validSessionKey(s) && !seen.has(s)) { seen.add(s); cleanOrder.push(s); }
            }
            // Keep any previously-ordered keys not currently visible (e.g. filtered out) at the end
            for (const prev of (data.groupOrders[bucket] || [])) {
              if (!seen.has(prev) && validSessionKey(prev)) { seen.add(prev); cleanOrder.push(prev); }
            }
            data.groupOrders[bucket] = cleanOrder.slice(0, 300);
          } else {
            const cur = (data.groupOrders[bucket] || []).filter((k) => !keySet.has(k));
            cur.unshift(keys[0]);
            data.groupOrders[bucket] = cur.slice(0, 300);
          }
        }
        hub.saveSessionGroups(data);
        overviewStale();
        send(res, 200, { ok: true, sessionGroups: data });
        return true;
      }
      if (action === 'assign') {
        const keys = (Array.isArray(b.keys) ? b.keys : [b.key]).map(String).filter(validSessionKey);
        if (!keys.length) { send(res, 400, { error: '대상 세션 키가 올바르지 않습니다' }); return true; }
        const groupId = String(b.groupId || '').trim();
        if (groupId && !data.groups.some((g) => g.id === groupId)) {
          send(res, 404, { error: '그룹을 찾을 수 없습니다' });
          return true;
        }
        for (const k of keys) {
          if (groupId) data.assignments[k] = groupId;
          else delete data.assignments[k];
        }
        hub.saveSessionGroups(data);
        overviewStale();
        send(res, 200, { ok: true, sessionGroups: data });
        return true;
      }
      send(res, 400, { error: '알 수 없는 세션 그룹 작업입니다' });
      return true;
    }
    if (p === '/api/session/archive') {
      const activeIds = new Set([
        ...Array.from(hub.terms.values()).filter(term => term.exited === null).map(term => parentSession(hub, term)),
        ...liveSessions().map(row => row.sessionId),
        ...Array.from(hub._sidechatJobs?.values() || []).filter(job => job.status === 'running').map(job => job.sessionId),
      ]);
      const hidden = projects.hidden();
      const eligible = (id) => {
        const doc = index.get(id);
        const last = doc?.msgs?.findLast(message => message.role === 'user' || message.role === 'assistant');
        return !archived.has(id) && !activeIds.has(id) && !hidden.has(id) &&
          last?.role === 'assistant' && !String(last.text).startsWith('⚙') && !doc.auto &&
          doc.mtime > 0 && Date.now() - doc.mtime >= archiveAge;
      };
      if (req.method === 'POST') {
        const { action, id } = await body(req);
        const next = new Set(archived);
        if (action === 'bulk') {
          for (const key of index.docs.keys()) if (eligible(key)) next.add(key);
        } else if (validSessionId(id) && action === 'restore') next.delete(id);
        else if (validSessionId(id) && action === 'archive' && index.get(id) && !activeIds.has(id) && !hidden.has(id)) next.add(id);
        else { send(res, 400, { error: '실행 중이거나 유효하지 않은 대화입니다.' }); return true; }
        writeJsonAtomic(archiveFile, [...next]);
        const count = Math.abs(archived.size - next.size);
        archived.clear();
        for (const key of next) archived.add(key);
        hub.publishEvent?.('recent', {});
        send(res, 200, { ok: true, count });
        return true;
      }
      if (req.method === 'GET') {
        const sessions = [...archived].filter(id => !hidden.has(id)).flatMap(id => {
          const doc = index.get(id);
          return doc ? [{ sessionId: id, title: sessionDisplayTitle(id, doc), agent: doc.agent, cwd: doc.cwd, mtime: doc.mtime }] : [];
        }).sort((a, b) => b.mtime - a.mtime);
        const eligibleCount = [...index.docs.keys()].filter(eligible).length;
        send(res, 200, { ok: true, sessions, eligibleCount });
        return true;
      }
    }
    if (p === '/api/webhooks') {
      const wn = hub.webhookNotifier;
      if (!wn) { send(res, 503, { ok: false, error: '웹훅 알림이 초기화되지 않았습니다.' }); return true; }
      if (req.method === 'GET') {
        send(res, 200, { ok: true, webhooks: wn.getPublicConfig() });
        return true;
      }
      if (req.method === 'POST') {
        const b = await body(req);
        try {
          if(b?.revision && b.revision!==wn.getPublicConfig().revision){send(res,409,{ok:false,error:'웹훅 설정이 변경되었습니다.'});return true;}
          const saved=wn.updateConfig(b||{});
          send(res,200,{ok:true,webhooks:saved});
        }catch{send(res,400,{ok:false,error:'저장하지 못했습니다. 채널 주소와 필수 입력을 확인하세요.'});}
        return true;
      }
    }
    if (p === '/api/webhooks/test' && req.method === 'POST') {
      const wn = hub.webhookNotifier;
      if (!wn) { send(res, 503, { ok: false, error: '웹훅 알림이 초기화되지 않았습니다.' }); return true; }
      if (!wn.enabled) { send(res, 400, { ok: false, error: '활성화된 웹훅 채널이 없습니다.' }); return true; }
      const {channel,revision}=(await body(req))||{};
      if(revision!==wn.getPublicConfig().revision){send(res,409,{ok:false,error:'웹훅 설정이 변경되었습니다.'});return true;}
      if(typeof channel!=='string' || wn.getPublicConfig().configured[channel]!==true){
        send(res,400,{ok:false,error:'저장된 테스트 채널을 선택하세요.'});
        return true;
      }
      const results = await wn.sendTest(channel);
      send(res,200,{ok:results.some(r=>r.ok),results,tests:wn.getPublicConfig().tests});
      return true;
    }
    if (p === '/api/recent') {
      const n = Number(url.searchParams.get('n') || 40), auto = url.searchParams.get('auto') === '1';
      const includeInternal = url.searchParams.get('includeInternal') === '1';
      const fresh = url.searchParams.get('fresh') === '1';
      const includeBranches = url.searchParams.get('branches') === '1';
      const agent = url.searchParams.get('agent') || '';
      const cacheKey = `${n}|${auto}|${includeInternal}|${includeBranches}|${agent}|${local(req)}`;
      if (!fresh) {
        const hit = recentCache.get(cacheKey);
        if (hit && Date.now() - hit.at < 2000) {
          send(res, 200, { sessions: hit.sessions });
          return true;
        }
      }
      if (fresh) { await hub.refreshIndex(); recentRevision++; recentCache.clear(); }
      const revision = recentRevision;
      conversationBranches.resolveLinks(hub.terms, hub.termSessionId);
      const hidden = new Set([...projects.hidden(), ...archived]);
      const owners = projects.sessionOwners();
      const { internalHubConversation } = require('./public/project-run-visibility');
      const appSessions = new Set([...hub.terms.values()].filter(isAppOnlyTerm)
        .map(t => hub.termSessionId?.(t)).filter(Boolean));
      const isInternalEphemeral = (s, titleText, hasCustomTitle) => {
        if (appSessions.has(s.sessionId) || internalHubConversation(s)) return true;
        if (s.structured) return false;
        const txt = String(titleText || s.firstPrompt || s.title || '').trim();
        const cwd = String(s.cwd || '');
        if (isOpenClawManagedSession(cwd)) return true;
        // AGY print mode can save a transcript without the subprocess working directory.
        if (s.agent === 'agy' && /^입력 항목은 참고 자료입니다\. 외부 도구를 사용하지 마세요\. 오늘의 AI 기술 동향을 한국어로/.test(txt)) return true;
        if (/^Answer the user's request concisely in the user's language\. Workspace directory: .+\. You MUST inspect the actual files, data, and git status\/diff\/log in the workspace directly/.test(txt)) return true;
        if (s.agent === 'codex' && /^Reply exactly HUB-[A-F0-9]+ without tools\.?$/i.test(txt)) return true;
        const appStoreRoot = path.resolve(baseDir || __dirname, 'data', 'store-apps') + path.sep;
        if (cwd && path.resolve(cwd).toLowerCase().startsWith(appStoreRoot.toLowerCase()) && !hasCustomTitle && !s.branch?.isBranch) return true;
        if ((!s.branch?.isBranch && /[\\/]\.hub-worktrees[\\/]/i.test(cwd)) ||
            /[\\/]hub-(?:project-plan|accept-cli|badge-probe|subagent-probe|app-export)-[\w-]+/i.test(cwd)) return true;
        if (/\[OpenClaw 비서 시스템 지침\]|\[CHBot 기능 목록/.test(txt)) return true;
        // Antigravity subagent child conversations start with SYSTEM_MESSAGE and have no user input (firstPrompt & title empty)
        if ((s.agent || '') === 'agy' && !s.firstPrompt && !hasCustomTitle && !s.title) return true;
        if (/^(?:You are an independent automated reviewer|Create a proposed work plan only\.|Read the entire UTF-8 project task file at\b|Answer the user question concisely based on the selected excerpt|Resolve this Git merge in the current integration worktree\.|\/plan\s+(?:This is an isolated QA test|Invoke exactly one built-in subagent|For an isolated local integration test)|Reply with (?:just|only|exactly)\s+(?:OK|HUB[A-Z0-9_-]+)\b)/i.test(txt)) return true;
        if (/^(?:\[?프로젝트\s*(?:통합|병합)|프로젝트 병합 최종 검증 세션:|\[병합\])/.test(txt)) return true;
        if (/\[사용자가 드래그해 선택한 부분\]|\[사이드 채팅 이전 질문\/답변\]/.test(txt)) return true;
        if (!hasCustomTitle) {
          const doc = index.get(s.sessionId);
          const firstMsg = String(doc?.msgs?.find((m) => m.role === 'user')?.text || '').slice(0, 800);
          const probe = firstMsg ? `${txt}\n${firstMsg}` : txt;
          if (/\[Primary Sources & Assumptions\]|\[Methods & Boundaries\]|\[Project version:\s*v?[\d.]/i.test(probe)) return true;
          if (/\[OpenClaw 비서 시스템 지침\]|\[CHBot 기능 목록/.test(probe)) return true;
          if (/\[완료 기준\][\s\S]{0,500}\[(?:작업 지시|선행 작업 완료 결과|검증)\]|\[(?:작업 지시|선행 작업 완료 결과)\][\s\S]{0,500}\[완료 기준\]/.test(probe)) return true;
        }
        return false;
      };
      const sgData = hub.loadSessionGroups?.() || { assignments: {} };
      const groupedSids = new Set(
        Object.keys(sgData.assignments || {})
          .filter((k) => k.startsWith('sid:'))
          .map((k) => k.slice(4)),
      );
      const rawLimit = includeInternal ? n : Math.min(800, Math.max(n * 4, groupedSids.size ? 500 : 160));
      const nativeChatIds = hub.structuredChat?.nativeIds?.() || new Set();
      const raw = (index.ready ? index.recent(rawLimit, auto, agent, hidden, owners)
        : recentSessions(rawLimit).filter((s) => !hidden.has(s.sessionId) && (!agent || (s.agent || 'claude') === agent)))
        .filter(s => !nativeChatIds.has(s.sessionId));
      const persistedChats = [
        ...(hub.structuredChat?.list(agent) || []),
        ...(!agent || agent === 'gemini' ? (hub.geminiChat?.list() || []).filter(chat => !chat.cli).map(chat => ({ ...chat, agent: 'gemini' })) : []),
      ];
      for (const chat of persistedChats) {
        if (!hidden.has(chat.id)) raw.push({ sessionId: chat.id, cwd: chat.cwd, title: chat.title || '새 대화',
          firstPrompt: chat.title || '', mtime: chat.updatedAt, lastUserAt: chat.updatedAt, agent: chat.agent,
          accountId: chat.account, structured: true, ...(chat.internalSession && { internalSession:true }), ...(chat.branch ? { branch: chat.branch } : {}) });
      }
      if (persistedChats.length) raw.sort((a, b) => (b.lastUserAt || b.mtime) - (a.lastUserAt || a.mtime));
      const linkedIds = includeBranches ? conversationBranches.linkedSessionIds() : new Set();
      if (index.ready && linkedIds.size) {
        const recentIds = new Set(raw.map(s => s.sessionId));
        for (const id of linkedIds) {
          if (recentIds.has(id) || hidden.has(id)) continue;
          const doc = index.get(id);
          if (!doc?.msgs.length || (agent && (doc.agent || 'claude') !== agent)) continue;
          raw.push({
            sessionId: id, agent: doc.agent || 'claude', cwd: doc.cwd, title: doc.title,
            firstPrompt: doc.firstPrompt, mtime: doc.mtime, lastUserAt: doc.lastUserAt || 0, auto: !!doc.auto,
          });
        }
      }
      const mapped = raw.map((s) => {
        const branch = s.branch || conversationBranches.branchMetaFor({ sessionId: s.sessionId, lookupTitleFn: (id) => sessionDisplayTitle(id, index.get(id)) });
        const customTitle = conversationBranches.getTitle(s.sessionId);
        const fallbackBranchTitle = branch?.isBranch ? (branch.branchTitle || (branch.parentTitle ? `(분기) ${String(branch.parentTitle).slice(0, 36)}` : null)) : null;
        const owner = owners.get(s.sessionId) || owners.get(branch?.parentSessionId) || owners.get(branch?.rootSessionId);
        const ideOnly = !s.structured && (s.agent || 'claude') === 'agy' && !hasAgyCliConversation(s.sessionId);
        return { ...s, _hasCustomTitle: Boolean(customTitle), title: customTitle || fallbackBranchTitle || conversationBranches.baseTitle(s.sessionId, s.title), projectId: owner?.projectId, ...(branch ? { branch } : {}), ...(ideOnly ? { ideOnly: true } : {}) };
      });
      const filtered = includeInternal ? mapped : mapped.filter((s) => !isInternalEphemeral(s, s.firstPrompt || s.title, s._hasCustomTitle));
      const top = filtered.slice(0, n);
      const topIds = new Set(top.map((s) => s.sessionId));
      const extras = filtered.filter(s => !topIds.has(s.sessionId) &&
        (groupedSids.has(s.sessionId) || linkedIds.has(s.sessionId)));
      const sessions = [...top, ...extras].map(({ _hasCustomTitle, ...rest }) => rest);
      const listed = await folderList(sessions, req, listedFolderKey);
      if (recentCache.size > 64) recentCache.clear();
      if (revision === recentRevision) recentCache.set(cacheKey, { at: Date.now(), sessions: listed });
      send(res, 200, { sessions: listed });
      return true;
    }
    if (p === '/api/recent/hide' && req.method === 'POST') {
      const { id } = await body(req);
      if (!validSessionId(id)) { send(res, 400, { error: '대화 ID가 올바르지 않습니다.' }); return true; }
      if (validStructuredId(id)) {
        const result = hub.structuredChat?.removeLocal(id);
        if (result === 'busy') { send(res, 409, { error: '대화가 실행 중입니다. 먼저 중단한 뒤 삭제하세요.' }); return true; }
        if (result !== 'removed') { send(res, 404, { error: '로컬 LLM 대화를 찾을 수 없습니다.' }); return true; }
        projects.hide(id);
        overviewStale();
        send(res, 200, { ok: true, deletedLocal: true });
        return true;
      }
      const activeTerm = [...hub.terms.values()].find((t) => t.exited === null && hub.termSessionId(t) === id);
      if (activeTerm || liveSessions().find((s) => s.sessionId === id)) { send(res, 409, { error: '이 대화가 현재 실행 중입니다. 먼저 터미널을 종료한 뒤 삭제하세요.' }); return true; }
      try {
        const deletedCli = await hub.eraseSingleRecord(id);
        hub.chatProgress?.drop(id);
        overviewStale();
        send(res, 200, { ok: true, deletedCli });
      }
      catch (e) { send(res, 500, { error: e.message || 'CLI 대화 기록 삭제에 실패했습니다.' }); }
      return true;
    }
    if (p === '/api/transcript/behavior-verification' && ['GET', 'POST'].includes(req.method)) {
      const execute = req.method === 'POST';
      if (execute && !require('./schedule-api-input').localAccess(req)) {
        send(res, 403, { error: '테스트 실행은 Hub가 설치된 PC에서 시작하세요.' });
        return true;
      }
      try {
        const input = execute ? await require('./verification-runs').readVerificationBody(req, 4096)
          : Object.fromEntries(url.searchParams);
        const { sid, scheduleRunId } = input;
        const scheduled = typeof scheduleRunId === 'string' && hub.findScheduleRun?.(scheduleRunId);
        if (!validSessionId(sid) || projects.hidden().has(sid) ||
            (scheduleRunId !== undefined && (!scheduled || scheduled.sessionId !== sid))) {
          send(res, 404, { error: '검증할 대화 또는 스케줄 실행을 찾을 수 없습니다.' });
          return true;
        }
        if (execute && scheduled && !scheduled.finishedAt) {
          send(res, 409, { error: '예약 실행이 끝난 뒤 같은 작업 폴더에서 검증을 시작하세요.' });
          return true;
        }
        const chat = validStructuredId(sid) ? hub.structuredChat?.load(sid) : hub.geminiChat?.load(sid);
        const term = [...hub.terms.values()].find(t => hub.termSessionId(t) === sid);
        const doc = index.get(sid);
        const cwd = scheduled ? scheduled.targetSnapshot?.primaryCwd : chat?.cwd || (!term?.meta?.remoteRun && term?.cwd) || doc?.cwd;
        if (!execute) {
          const records = hub.verificationRuns?.list(sid) || [];
          const runs = records.filter(run => scheduleRunId === undefined || run.scheduleRunId === scheduleRunId)
            .map(({ workspace, ...run }) => run);
          send(res, 200, { runs });
        } else if (!cwd || !hub.verifyProjectBehavior) {
          send(res, 409, { error: '이 실행에서 사용할 수 있는 로컬 작업 폴더를 찾을 수 없습니다.' });
        } else {
          const { workspace, ...run } = await hub.verifyProjectBehavior(undefined, undefined, cwd, input, { sid, scheduleRunId });
          send(res, 200, { run });
        }
      } catch (error) {
        if (!error.status) throw error;
        send(res, error.status, { error: error.message });
      }
      return true;
    }
    if (p === '/api/transcript/verification' && req.method === 'POST') {
      const { readVerificationBody, runEvidence } = require('./verification-runs');
      let input;
      try { input = await readVerificationBody(req); }
      catch (error) { send(res, error.status || 400, { error: error.message }); return true; }
      const { sid, at, stamp, kind, path: wanted, version, criteria, evidence, thumbnail, previousId } = input;
      const parsed = runEvidence(kind, criteria, evidence);
      if (!hub.verificationRuns || !parsed || !validSessionId(sid) || projects.hidden().has(sid)
        || !Number.isSafeInteger(at) || at < 0 || typeof wanted !== 'string'
        || typeof version !== 'string' || !/^"[\d.-]{5,100}"$/.test(version)
        || (previousId !== undefined && typeof previousId !== 'string')) {
        send(res, 400, { error: '검증 기록 정보가 올바르지 않습니다.' });
        return true;
      }
      const doc = index.get(sid);
      const messages = doc && (termEvents ? termEvents.mergeIntoMessages(doc.msgs, sid) : doc.msgs);
      const message = messages?.[at];
      if (message?.role !== 'assistant' || message.ts !== stamp) {
        send(res, 409, { error: '검증 대상 응답이 변경되었습니다.' });
        return true;
      }
      const term = [...hub.terms.values()].find(t => hub.termSessionId(t) === sid);
      const item = (await hub.artifacts.list(sid, { termId: term?.id })).find(item => item.path === wanted);
      let stat;
      try { if (item) stat = await fs.promises.stat(item.path); } catch {}
      const actual = stat && `"${stat.size}-${stat.mtimeMs}-${stat.ctimeMs}"`;
      const compatible = kind === 'image' ? item?.ext === 'png' : kind === 'html'
        ? /^(html|htm)$/.test(item?.ext) : /^(json|csv|tsv)$/.test(item?.ext);
      if (!compatible || actual !== version || !stat.isFile()) {
        send(res, 409, { error: '파일이 바뀌었습니다. 같은 조건으로 다시 검사해 주세요.' });
        return true;
      }
      const thumb = typeof thumbnail === 'string' && thumbnail.length <= 260000 &&
        /^data:image\/png;base64,[\w+/]+=*$/.test(thumbnail) ? thumbnail : undefined;
      try {
        const run = hub.verificationRuns.add({ sid, at, stamp, path: wanted, version, kind, ...parsed, thumbnail: thumb, previousId });
        send(res, 200, { run });
      } catch (err) {
        if (err.status !== 409) throw err;
        send(res, 409, { error: '이전 실행의 검증 조건과 일치하지 않습니다.' });
      }
      return true;
    }
    if (p === '/api/transcript/work-diff' && req.method === 'GET') {
      const id = url.searchParams.get('id');
      const doc = validSessionId(id) && !projects.hidden().has(id) ? index.get(id) : null;
      const resultId = url.searchParams.get('result'), file = url.searchParams.get('file');
      const entry = doc?.msgs.find(message => message.workResult?.id === resultId)?.workResult?.files.find(item => item.path === file);
      if (!entry) { send(res, 404, { error: '기록된 변경 내용을 찾을 수 없습니다.' }); return true; }
      try { send(res, 200, await require('./chat-work-diff').chatWorkDiff(doc, entry)); }
      catch { send(res, 404, { error: '기록된 변경 내용을 찾을 수 없습니다.' }); }
      return true;
    }
    if (p === '/api/transcript/questions' && req.method === 'GET') {
      const id = String(url.searchParams.get('id') || '').trim();
      if (!id || projects.hidden().has(id)) { send(res, 404, { ok: false, questions: [] }); return true; }
      let d = index.get(id);
      if (!d && validSessionId(id)) {
        const file = transcriptFile(hub, id);
        if (file) await index.updateFile(file);
        d = index.get(id);
      }
      if (d) await index.updateFile(d.file);
      const msgs = d ? (termEvents ? termEvents.mergeIntoMessages(d.msgs, id) : d.msgs) : (transcript(id)?.messages || []);
      const questions = [];
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        if (!m || m.role !== 'user') continue;
        const clean = String(m.text || '')
          .replace(/<external_codex_apps_[^>]*>[\s\S]*?<\/external_codex_apps_[^>]*>/gi, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (!clean) continue;
        questions.push({ gi: i, text: clean.slice(0, 140), ts: m.ts || '' });
      }
      send(res, 200, { ok: true, total: msgs.length, questions });
      return true;
    }
    if (p === '/api/session/reference' && req.method === 'GET') {
      const name = url.searchParams.get('name');
      const reference = name && readSessionReferenceFile(path.join(baseDir, 'data', 'project-prompts'), name);
      const id = name ? reference?.sessionId : url.searchParams.get('id');
      if (!validSessionId(id) || projects.hidden().has(id)) {
        send(res, 404, { error: '참조할 대화 기록이 없습니다.' });
      } else {
        const record = validStructuredId(id) ? hub.structuredChat?.load(id) :
          validGeminiId(id) ? hub.geminiChat?.load(id) : index.get(id);
        const title = sessionDisplayTitle(id, record) || reference?.title || record?.firstPrompt?.split('\n')[0].slice(0, 120);
        const content = url.searchParams.get('meta') === '1' ? undefined : reference?.content;
        send(res, 200, { ok: true, sessionId: id, title, content });
      }
      return true;
    }
    if (p === '/api/session/reference' && req.method === 'POST') {
      const input = await body(req);
      const term = input?.termId ? hub.terms.get(String(input.termId)) : null;
      const id = input?.sessionId || (term && hub.termSessionId(term));
      if (!validSessionId(id) || projects.hidden().has(id)) {
        send(res, 404, { error: '참조할 대화 기록이 없습니다.' });
        return true;
      }
      let record;
      if (validStructuredId(id) || validGeminiId(id)) {
        const chat = validStructuredId(id) ? hub.structuredChat?.load(id) : hub.geminiChat?.load(id);
        if (chat) record = { ...chat, messages: chat.messages.slice(-2000), base: Math.max(0, chat.messages.length - 2000) };
      } else {
        const source = index.get(id)?.file || transcriptFile(hub, id);
        if (source) await index.updateFile(source);
        record = transcriptFromIndex(id, -1, 2000) || transcript(id, 2000);
      }
      const doc = index.get(id);
      const title = sessionDisplayTitle(id, record) || doc?.firstPrompt?.split('\n')[0].slice(0, 120);
      const reference = record && writeSessionReferenceFile(path.join(baseDir, 'data', 'project-prompts'), id, { ...record, title });
      send(res, reference ? 200 : 404, reference
        ? { ok: true, path: reference, title, sessionId: id }
        : { error: '참조할 대화 기록이 없습니다.' });
      return true;
    }
    if (p === '/api/transcript') {
      const id = url.searchParams.get('id'), at = Number(url.searchParams.get('at') ?? -1);
      const limit = Number(url.searchParams.get('limit') || 120);
      if (projects.hidden().has(id)) { send(res, 404, { error: '허브에서 제거한 대화 기록입니다.', hidden: true }); return true; }
      conversationBranches.resolveLinks(hub.terms, hub.termSessionId);
      let d = index.get(id);
      if (!d && validSessionId(id)) {
        const file = transcriptFile(hub, id);
        if (file) await index.updateFile(file);
        else if (Date.now() - hub.getLastIndexAt() > 1500) await hub.refreshIndex();
        d = index.get(id);
      }
      if (d) await index.updateFile(d.file, { codexAnswers: true, workResults: true });
      const out = transcriptFromIndex(id, at, limit) || transcript(id);
      if (out?.agent === 'codex' && out.messages?.length) {
        const turns = out.messages.map(m => m.codexTurnId).filter(Boolean);
        const usage = await readTurnTokens(turns).catch(() => ({}));
        for (const m of out.messages) {
          if (usage[m.codexTurnId]) m.codexUsage = usage[m.codexTurnId];
        }
        out.usageRev = out.messages.map(m => m.codexUsage?.map(row => row.events + ':' + row.account).join(',') || '').join(';');
      }
      if (out?.agent === 'codex') for (const message of out.messages || []) {
        const goal = message.role === 'user' && codexGoalContext(message.text);
        if (goal) message.text = goal.command || '/goal';
      }
      if (out && !out.lineage && id) out.lineage = conversationBranches.lineageFor(id, (sid) => sessionDisplayTitle(sid, index.get(sid)));
      if (out && !out.error && (d?.agent === 'agy' || out.agent === 'agy') && id && !hasAgyCliConversation(id)) out.ideOnly = true;
      if (out && typeof out === 'object') Object.assign(out, directHistory.update(
        directKeys(id, url.searchParams.get('termId')), url.searchParams.get('directRev'),
      ));
      if (out && typeof out === 'object' && !out.error) {
        const tag = crypto.createHash('sha1').update(JSON.stringify(out)).digest('base64url').slice(0, 20);
        if (url.searchParams.get('ifTag') === tag) {
          send(res, 200, { unchanged: true, etag: tag });
          return true;
        }
        out.etag = tag;
      }
      send(res, 200, out);
      return true;
    }
    if (p === '/api/transcript/title' && req.method === 'POST') {
      const b = await body(req);
      const requested = String(b.id || '').trim();
      const synthetic = requested.startsWith('term:');
      const termId = String(b.termId ?? (synthetic ? requested.slice(5) : ''));
      const term = termId && hub.terms.get(termId);
      const title = String(b.title || '').trim().slice(0, 140);
      if ((termId && !/^\d+$/.test(termId)) || (synthetic && (!termId || requested !== `term:${termId}`))) {
        send(res, 400, { error: '터미널 ID가 올바르지 않습니다.' });
        return true;
      }
      if (termId && !term) { send(res, 404, { error: '터미널 ID가 올바르지 않습니다.' }); return true; }
      const linkedId = term && (parentSession(hub, term) || ovSnap?.terms?.find(t => t.id === termId)?.sessionId);
      const id = requested && !synthetic ? requested : linkedId;
      if (id && (!validSessionId(id) || (linkedId && linkedId !== id))) {
        send(res, 400, { error: '대화 ID가 올바르지 않습니다.' });
        return true;
      }
      if (!id && !term) { send(res, 400, { error: '대화 ID 또는 터미널 ID가 필요합니다.' }); return true; }
      const saved = id ? conversationBranches.setTitle(id, title) : title || null;
      const targets = [...hub.terms.values()].filter(t => t === term || (id && parentSession(hub, t) === id));
      for (const t of targets) {
        let defaultTitle = t.meta?.defaultTitle ?? t.title;
        // Older Hub versions stored the override in both terminal title fields.
        if (t.meta?.defaultTitle == null && t.meta?.customTitle && t.meta.customTitle === defaultTitle) {
          const project = t.meta.projectTask && projects?.list().find(p => p.id === t.meta.projectTask.projectId);
          const task = project?.tasks.find(task => task.id === t.meta.projectTask.taskId);
          const parent = task?.parentId && project.tasks.find(item => item.id === task.parentId);
          defaultTitle = task ? (parent ? `${parent.title} › ${task.title}` : task.title)
            : path.win32.basename(t.meta.cmd || t.cmd || 'terminal').replace(/\.exe$/i, '');
        }
        const meta = { customTitle: saved || '', defaultTitle };
        const persisted = hub.ptyPost?.(t.id, '/meta', { id: t.id, meta });
        if (!id && !(await persisted)?.ok) {
          send(res, 502, { error: '세션 명칭을 저장하지 못했습니다.' });
          return true;
        }
        t.meta = { ...t.meta, ...meta };
        t.title = defaultTitle;
      }
      overviewStale();
      const branch = id && conversationBranches.branchMetaFor({ sessionId: id });
      send(res, 200, { ok: true, title: saved, sessionId: id || null,
        displayTitle: saved || branch?.branchTitle || (id ? sessionDisplayTitle(id, index.get(id)) : null) });
      return true;
    }
    if ((p === '/api/transcript/fork' || p === '/api/transcript/edit') && req.method === 'POST') {
      await handleForkOrEdit(p, req, res, body, send);
      return true;
    }
    if (!hub._sidechatJobs) hub._sidechatJobs = new Map();
    if (p === '/api/transcript/direct-calls') {
      if (req.method === 'GET') {
        const sid = url.searchParams.get('id');
        if (sid && projects.hidden().has(sid)) { send(res, 404, { ok: false }); return true; }
        send(res, 200, { ok: true, ...directHistory.update(
          directKeys(sid, url.searchParams.get('termId')), url.searchParams.get('directRev'),
        ) });
        return true;
      }
      if (req.method === 'POST') {
        const b = await body(req);
        if (b.action === 'import') {
          const sid = String(b.sessionId || '');
          const termId = String(b.termId || '');
          const key = directKeys(sid, termId)[0];
          if (!key || (sid && projects.hidden().has(sid)) || !Array.isArray(b.entries)) {
            send(res, 400, { ok: false }); return true;
          }
          const entries = b.entries.slice(-30).filter(item =>
            item && typeof item.id === 'string' && /^dc-[\w-]{1,80}$/.test(item.id) &&
            ['done', 'error'].includes(item.status) && ['claude', 'codex', 'agy'].includes(item.agent)
          ).map(item => ({
            id: item.id, sessionId: sid, termId, agent: item.agent, status: item.status,
            afterIndex: Number.isSafeInteger(item.afterIndex) ? item.afterIndex : -1,
            ts: Number.isFinite(item.ts) ? item.ts : 0, ms: Number.isFinite(item.ms) ? item.ms : 0,
            question: String(item.question || '').slice(0, 2000), reply: String(item.reply || '').slice(0, 150000),
            error: String(item.error || '').slice(0, 2000), model: String(item.model || '').slice(0, 120),
            effort: String(item.effort || '').slice(0, 30), accountLabel: String(item.accountLabel || '').slice(0, 120),
          }));
          directHistory.importLegacy(key, entries);
          hub.publishEvent?.('direct', { sessionId: sid, termId });
          send(res, 200, { ok: true });
          return true;
        }
        directHistory.remove(directKeys(b.sessionId, b.termId), b.callId);
        hub.publishEvent?.('direct', { sessionId: b.sessionId, termId: b.termId });
        send(res, 200, { ok: true });
        return true;
      }
    }
    if (p === '/api/transcript/sidechat/status' && req.method === 'GET') {
      const jobId = String(url.searchParams.get('jobId') || '').trim();
      const job = hub._sidechatJobs.get(jobId);
      if (!job) { send(res, 404, { ok: false, error: '작업을 찾을 수 없습니다.' }); return true; }
      send(res, 200, {
        ok: job.status !== 'error',
        status: job.status,
        ...(job.cancelled && { cancelled: true }),
        reply: job.reply || '',
        error: job.error || '',
        agent: job.agent,
        accountId: job.accountId,
        accountLabel: job.accountLabel,
        model: job.model,
        effort: job.effort,
        ms: job.ms || (Date.now() - job.startedAt),
        native: !!job.native,
      });
      return true;
    }
    if (p === '/api/transcript/sidechat/cancel' && req.method === 'POST') {
      const b = await body(req);
      const job = hub._sidechatJobs.get(String(b.jobId || '').trim());
      if (job && job.status === 'running') {
        job.cancelled = true;
        try { job.ac?.abort(); } catch {}
        overviewStale();
      }
      send(res, 200, { ok: true });
      return true;
    }
    if (p === '/api/chat/handoff' && req.method === 'POST') {
      try {
        const input = await body(req);
        const groups = hub.loadSessionGroups?.();
        const id = typeof input.sessionId === 'string' ? input.sessionId : '';
        if (id && projects.hidden().has(id)) throw new Error('대화 기록을 찾을 수 없습니다.');
        if (input.target === 'api') {
          const term = input.termId ? hub.terms.get(String(input.termId)) : null;
          const sid = id || (term && hub.termSessionId(term));
          if (!sid || projects.hidden().has(sid)) throw new Error('이어갈 CLI 대화 기록을 찾을 수 없습니다.');
          const source = index.get(sid);
          if (source?.file) await index.updateFile(source.file);
          const record = transcriptFromIndex(sid, -1, 40);
          if (!record?.messages?.length) throw new Error('이어갈 CLI 대화 기록을 찾을 수 없습니다.');
          const group = groups?.assignments?.[`sid:${sid}`] || (term && groups?.assignments?.[`term:${term.id}`]) || '';
          const messages = chatHandoffMessages(record.messages);
          if (!messages.length) throw new Error('이어갈 메시지가 없습니다.');
          if (input.effort !== undefined &&
            !(await require('./local-llm-servers').localServers(hub).efforts(input.serverId || 'default', input.model)).includes(input.effort)) {
            throw new Error('모델이 지원하는 추론 설정을 선택하세요.');
          }
          const chat = hub.structuredChat.create({ agent: 'local', cwd: record.cwd || term?.cwd, group,
            serverId: input.serverId, account: input.model, effort: input.effort }, { title: record.title, messages });
          if (group) require('./chat-session-group')(hub, chat);
          send(res, 201, { ok: true, id: chat.id });
          return true;
        }
        const source = validStructuredId(id) && hub.structuredChat?.load(id);
        if (input.target !== 'cli' || source?.agent !== 'local') throw new Error('이어갈 API 대화를 찾을 수 없습니다.');
        if (!['claude', 'codex', 'agy'].includes(input.agent)) throw new Error('이어갈 CLI를 선택하세요.');
        if (hub.structuredChat.activeStates()[id] || source.queue?.length) throw new Error('현재 작업과 대기 메시지를 먼저 처리하세요.');
        const msgs = chatHandoffMessages(source.messages);
        if (!msgs.length) throw new Error('이어갈 메시지가 없습니다.');
        const result = await hub.switchAccount({
          account: `__cli__:${input.agent}`, requestedAgent: input.agent, skip: false, verifyFollowUp: true,
          followUp: '이전 대화의 진행 상황을 파악하고 다음 지시를 기다려 주세요.',
        }, { id, agent: 'local', cwd: source.cwd, title: source.title, msgs });
        send(res, result.ok ? 200 : 400, result);
      } catch (error) {
        send(res, 400, { ok: false, error: error.message });
      }
      return true;
    }
    if (p === '/api/delegation/config' && req.method === 'GET') {
      send(res, 200, { ok: true, config: hub.aiDelegation?.getConfig() || {} });
      return true;
    }
    if (p === '/api/delegation/config' && req.method === 'POST') {
      const b = await body(req);
      send(res, 200, { ok: true, config: hub.aiDelegation?.saveConfig(b) || {} });
      return true;
    }
    if (p === '/api/delegation/state' && req.method === 'GET') {
      send(res, 200, { ok: true, ...(hub.aiDelegation?.getPublicState() || { config: {}, approvals: [], pipelines: [] }) });
      return true;
    }
    if (p === '/api/delegation/approve' && req.method === 'POST') {
      const b = await body(req);
      const ok = !!hub.aiDelegation?.resolveApproval(b.id, b.approved === true);
      send(res, ok ? 200 : 404, { ok, ...(ok ? {} : { error: '대기 중인 승인 요청을 찾을 수 없습니다.' }) });
      return true;
    }
    if (p === '/api/delegation/pipeline/cancel' && req.method === 'POST') {
      const b = await body(req);
      const ok = !!hub.aiDelegation?.cancelPipeline(b.id);
      send(res, ok ? 200 : 404, { ok });
      return true;
    }
    if (p === '/api/delegation/after' && req.method === 'POST') {
      const b = await body(req);
      const del = hub.aiDelegation;
      if (!del) { send(res, 503, { ok: false, error: 'aiDelegation unavailable' }); return true; }
      const delCfg = del.getConfig();
      const rawAgents = b.apiOnly === true ? [] : Array.isArray(b.agents) && b.agents.length
        ? b.agents
        : (b.agent ? [b.agent] : (delCfg.allowedAgents || ['claude', 'codex']).filter((a) => a !== 'gflow'));
      const targetAgents = [...new Set(rawAgents.map((a) => String(a || '').toLowerCase()).filter((a) => ['claude', 'codex', 'agy', 'gflow'].includes(a)))];
      const apiTargets = b.includeApi === false ? [] : apiReviewTargets(hub, delCfg.afterApi);
      if (b.apiOnly === true && !apiTargets.length) { send(res, 400, { ok: false, error: '등록된 API 검토 모델을 선택하세요.' }); return true; }
      if (!targetAgents.length && !apiTargets.length) targetAgents.push('claude');
      const question = String(b.question || '').trim().slice(0, 2000);
      if (!question) { send(res, 400, { ok: false, error: '검토/분석 지시를 입력하세요.' }); return true; }
      const termId = String(b.termId || '').trim();
      const sessionId = String(b.sessionId || '').trim();
      const cwd = String(b.cwd || '').trim();
      const pipe = del.createPipeline({ kind: 'after', agent: [...targetAgents, ...apiTargets.map(target => target.label)].join(','), question, sessionId, termId, cwd });
      const tok = req.headers['x-token'] || url.searchParams.get('t') || '';
      // Server-side watcher: waits for active terminal turn to finish, then runs ALL target reviewer AIs in parallel
      const started = Date.now();
      let idleTicks = 0;
      const timer = setInterval(async () => {
        const cur = del.getPipeline(pipe.id);
        if (!cur || cur.status !== 'waiting-turn') { clearInterval(timer); return; }
        const t = termId ? hub.terms.get(termId) : null;
        const info = t ? hub.termInfo(t) : null;
        const st = info?.status || 'idle';
        if (st === 'busy' || info?.needsInput) { cur.sawBusy = true; idleTicks = 0; return; }
        idleTicks += 1;
        const ready = cur.sawBusy ? idleTicks >= 2 : (idleTicks >= 4 || !t);
        if (!ready && Date.now() - started < 15 * 60_000) return;
        clearInterval(timer);
        del.updatePipeline(pipe.id, { status: 'running' });
        let diffSnippet = '';
        if (cwd && fs.existsSync(cwd)) {
          try {
            const { execFile } = require('node:child_process');
            const runGit = (args) => new Promise((ok) => execFile('git', ['-C', cwd, ...args], { timeout: 4000, windowsHide: true, maxBuffer: 512 * 1024 }, (e, out) => ok(e ? '' : String(out || '').trim())));
            const [stat, diff] = await Promise.all([runGit(['diff', '--stat']), runGit(['diff'])]);
            if (stat || diff) diffSnippet = `[Git 변경 요약]\n${stat}\n\n[Git Diff 발췌]\n${diff.slice(0, 6000)}`;
          } catch {}
        }
        const { redactSecrets } = require('./ai-delegation');
        const fullQ = [question, diffSnippet ? redactSecrets(diffSnippet) : ''].filter(Boolean).join('\n\n');
        const compareId = targetAgents.length + apiTargets.length > 1 ? `cmp-after-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` : '';
        const reviewSid = sessionId || (t && hub.termSessionId(t));
        const curDoc = reviewSid ? index.get(reviewSid) : null;
        if (curDoc?.file) await index.updateFile(curDoc.file).catch(() => {});
        const afterIndex = curDoc?.msgs?.length ? curDoc.msgs.length - 1 : -1;
        const tRun = Date.now();
        try {
          const cliWork = targetAgents.map(async (ag) => {
            const pinnedAcc = String(b.account || delCfg.accounts?.[ag] || '').trim();
            const pinnedModel = String(b.model || delCfg.models?.[ag] || '').trim();
            const pinnedEffort = String(b.effort || delCfg.efforts?.[ag] || '').trim();
            const callId = `dc-after-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            const resp = await fetch(`http://127.0.0.1:${port}/api/transcript/sidechat`, {
              method: 'POST',
              headers: { 'x-token': tok, 'content-type': 'application/json' },
              body: JSON.stringify({
                callId,
                compareId,
                afterIndex,
                sessionId,
                termId,
                cwd,
                agent: ag,
                account: pinnedAcc,
                model: pinnedModel,
                effort: pinnedEffort,
                fast: pinnedEffort === 'low',
                question: fullQ,
                allowReadTools: true,
                stream: false,
                caller: 'user',
                depth: 0,
              }),
            });
            const data = await resp.json().catch(() => ({ ok: false, error: `HTTP ${resp.status}` }));
            return { agent: ag, ok: resp.ok && data?.ok !== false, reply: String(data?.reply || ''), error: data?.error || '' };
          }).map((job, i) => job.catch(() => ({ agent: targetAgents[i], ok: false, error: 'CLI 검토 요청에 실패했습니다.' })));
          const context = chatHandoffMessages(curDoc?.msgs || []).slice(-6)
            .map(message => `${message.role}: ${message.text}`).join('\n\n');
          const apiWork = apiTargets.map(target => runApiReview(target, [redactSecrets(fullQ), context].filter(Boolean).join('\n\n'),
            () => del.getPipeline(pipe.id)?.status === 'cancelled'));
          const settled = await Promise.all([...cliWork, ...apiWork]);
          if (del.getPipeline(pipe.id)?.status === 'cancelled') return;
          const okCount = settled.filter((x) => x.ok).length;
          const reply = settled.map(x => `@${x.agent}: ${x.ok ? x.reply : x.error || '후행 검토 실패'}`).join('\n\n');
          del.updatePipeline(pipe.id, { status: okCount ? 'done' : 'error',
            ...(okCount ? { reply } : { error: reply }), ms: Date.now() - tRun });
        } catch (err) {
          if (del.getPipeline(pipe.id)?.status === 'cancelled') return;
          del.updatePipeline(pipe.id, { status: 'error', error: err.message || '후행 검토 실패', ms: Date.now() - tRun });
        }
      }, 1500);
      timer.unref?.();
      send(res, 200, { ok: true, pipeline: pipe });
      return true;
    }
    if (p === '/api/transcript/sidechat' && req.method === 'POST') {
      const t0 = Date.now();
      const b = await body(req);
      const id = String(b.sessionId || '').trim();
      if (id && projects.hidden().has(id)) { send(res, 404, { ok: false, error: '허브에서 제거한 대화 기록입니다.' }); return true; }
      const selectedText = Array.from(String(b.selectedText || '').trim()).slice(0, 2400).join('');
      let question = String(b.question || '').trim().slice(0, 6000);
      if (!question) { send(res, 400, { error: '질문을 입력하세요.' }); return true; }
      const d = id ? index.get(id) : null;
      const fallback = (!d && id) ? transcript(id, 24) : null;
      const msgs = d?.msgs || fallback?.messages || [];
      const agent = ['claude', 'codex', 'agy', 'gflow', 'local'].includes(b.agent) ? b.agent : (d?.agent || 'claude');
      const caller = b.caller === 'ai' ? 'ai' : 'user';
      const depth = Math.max(0, Number(b.depth || 0) || 0);
      const termIdHint0 = String(b.termId || '').trim();
      const del = hub.aiDelegation;
      const delCfg = del?.getConfig?.() || {};
      let policy = {
        ok: true,
        requireApproval: false,
        redactSecrets: delCfg.redactSecrets !== false,
        pinnedAccount: delCfg.accounts?.[agent] || '',
        pinnedModel: delCfg.models?.[agent] || '',
        pinnedEffort: delCfg.efforts?.[agent] || '',
      };
      if (del && (caller === 'ai' || depth > 0)) {
        policy = del.evaluatePolicy({ caller, agent, sessionKey: id || (termIdHint0 ? `term:${termIdHint0}` : 'default'), depth });
        if (!policy.ok) { send(res, 403, { ok: false, code: policy.code, error: policy.error }); return true; }
        if (policy.requireApproval) {
          const fromTerm = termIdHint0 ? hub.terms.get(termIdHint0) : null;
          const fromLabel = fromTerm ? (hub.termInfo(fromTerm)?.title || `t:${termIdHint0}`) : (id ? id.slice(0, 8) : 'AI 세션');
          const decision = await del.requestApproval({ fromTermId: termIdHint0, fromSessionId: id, fromLabel, agent, question, cwd: String(b.cwd || d?.cwd || '') });
          if (!decision.approved) {
            send(res, 403, { ok: false, code: decision.reason || 'rejected', error: decision.reason === 'timeout' ? '사용자 승인 대기 시간이 초과되었습니다.' : '사용자가 타 AI 호출을 거절했습니다.' });
            return true;
          }
        }
        del.recordCall(id || (termIdHint0 ? `term:${termIdHint0}` : 'default'));
      }
      const cwd = (d?.cwd && fs.existsSync(d.cwd)) ? d.cwd : (b.cwd && fs.existsSync(b.cwd) ? b.cwd : os.homedir());
      const wantStream = b.stream === true;
      const allowReadTools = b.allowReadTools === true;
      let model = String(b.model || policy.pinnedModel || '').trim();
      const requestedEffort = String(b.effort || policy.pinnedEffort || '').trim();
      let effectiveEffort = requestedEffort || (agent === 'gflow' ? '16:9' : (b.fast === false ? '' : 'low'));

      const fallbackCodexHome = agent === 'codex' ? inferCodexHomeFromFile?.(d?.file) : '';
      let resolvedAcc, directLocal;
      const effectiveAccInput = String(b.account || policy.pinnedAccount || '').trim();
      if (agent === 'local') {
        if (caller !== 'user' || depth > 0) { send(res, 403, { ok: false, error: '로컬 직접 호출은 사용자 요청으로 실행하세요.' }); return true; }
        try {
          directLocal = await localDirectTarget(hub, effectiveAccInput, model, requestedEffort);
          model = directLocal.model;
          effectiveEffort = directLocal.effort;
          resolvedAcc = { ok: true, accountId: directLocal.server.id, accountLabel: directLocal.server.label || directLocal.server.id };
        } catch (error) {
          send(res, 400, { ok: false, error: error.message });
          return true;
        }
      } else if (agent === 'gflow') {
        const rawAcc = effectiveAccInput;
        const termIdHint = String(b.termId || '').trim();
        const linkedTerm = termIdHint ? hub.terms.get(termIdHint) : null;
        const swapAccounts = hub.agySwap?.getFast?.().accounts || [];
        const activeSwap = swapAccounts.find((a) => a.active);
        const benefitsMap = hub.googleBenefits?.getFast?.().accounts || {};
        const isFlowAuthed = (em) => Boolean(em && benefitsMap[em.toLowerCase()]?.flow?.ok);
        const firstFlowAuthed = Object.values(benefitsMap).find((x) => x?.flow?.ok)?.email || '';
        const rawEmail = rawAcc.startsWith('agyswap:') ? rawAcc.slice(8) : (rawAcc.includes('@') ? rawAcc : '');
        const sessionEmail = linkedTerm?.account?.email || '';
        const chosenEmail = rawEmail
          || (isFlowAuthed(sessionEmail) ? sessionEmail : '')
          || (isFlowAuthed(activeSwap?.email) ? activeSwap.email : '')
          || firstFlowAuthed
          || sessionEmail
          || activeSwap?.email
          || swapAccounts[0]?.email
          || '';
        resolvedAcc = {
          ok: true,
          agent: 'gflow',
          accountId: chosenEmail ? `agyswap:${chosenEmail}` : 'default',
          accountLabel: chosenEmail || 'gflow (기본)',
          email: chosenEmail,
          env: {},
        };
      } else {
        resolvedAcc = hub.resolveCliAccountEnv
          ? await hub.resolveCliAccountEnv(agent, effectiveAccInput, { fallbackCodexHome })
          : { ok: true, agent, accountId: 'default', accountLabel: `${agent.toUpperCase()} (기본)`, env: fallbackCodexHome ? { CODEX_HOME: fallbackCodexHome } : {} };
      }
      if (!resolvedAcc.ok) { send(res, 400, { ok: false, error: resolvedAcc.error }); return true; }
      const cliEnv = { ...process.env, ...(resolvedAcc.env || {}), HUB_SIDECHAT_DEPTH: String(depth + 1) };
      const meArgs = ['gflow', 'local'].includes(agent) ? [] : cliModelEffortArgs(agent, model, effectiveEffort);

      // Direct @CLI calls get richer context + read-only workspace inspection; drag-select sidechat stays compact
      const normSel = selectedText.replace(/\s+/g, ' ').slice(0, 80);
      const msgWindow = allowReadTools ? 12 : 6;
      const msgCharCap = allowReadTools ? 1200 : 700;
      let ctxMsgs = msgs.slice(-msgWindow);
      if (normSel) {
        const hitIdx = msgs.findIndex((m) => String(m.text || '').replace(/\s+/g, ' ').includes(normSel));
        if (hitIdx >= 0) ctxMsgs = msgs.slice(Math.max(0, hitIdx - Math.floor(msgWindow / 2)), Math.min(msgs.length, hitIdx + Math.ceil(msgWindow / 2)));
      }
      const { redactSecrets } = require('./ai-delegation');
      const shouldRedact = policy.redactSecrets !== false && (caller === 'ai' || b.redactSecrets !== false);
      const safeStr = (s) => (shouldRedact ? redactSecrets(s) : s);
      if (shouldRedact) question = redactSecrets(question);
      const ctxText = safeStr(ctxMsgs.map((m) => `[${m.role}] ${String(m.text || '').slice(0, msgCharCap)}`).join('\n\n'));
      const histText = Array.isArray(b.history) && b.history.length
        ? safeStr(b.history.slice(-4).map((h) => `[${h.role === 'user' ? 'User' : 'Assistant'}] ${String(h.text || '').slice(0, 600)}`).join('\n'))
        : '';
      const instruction = allowReadTools
        ? `Answer the user's request concisely in the user's language. Workspace directory: ${cwd}. You MUST inspect the actual files, data, and git status/diff/log in the workspace directly using read-only tools before answering — do NOT guess solely from conversation excerpts. Do NOT modify files or stop running processes.`
        : 'Answer the user question concisely based on the selected excerpt and conversation context below. Do not modify files or run tools.';
      let wsGitSnap = '';
      if (allowReadTools && cwd && fs.existsSync(cwd)) {
        try {
          const { execFile } = require('node:child_process');
          const runGitQuick = (args) => new Promise((ok) => execFile('git', ['-C', cwd, ...args], { timeout: 2500, windowsHide: true, maxBuffer: 256 * 1024 }, (e, out) => ok(e ? '' : String(out || '').trim())));
          const [gSt, gDiffStat] = await Promise.all([runGitQuick(['status', '--short']), runGitQuick(['diff', '--stat'])]);
          if (gSt || gDiffStat) {
            wsGitSnap = safeStr([
              gSt ? `[실제 git status --short]\n${gSt.slice(0, 2000)}` : '',
              gDiffStat ? `[실제 git diff --stat]\n${gDiffStat.slice(0, 2000)}` : '',
            ].filter(Boolean).join('\n\n'));
          }
        } catch {}
      }
      const prompt = [
        instruction,
        wsGitSnap,
        ctxText ? `[기존 대화 맥락 (최근 ${ctxMsgs.length}건)]\n${ctxText}` : '',
        selectedText ? `[사용자가 선택한 부분]\n${selectedText}` : '',
        histText ? `[사이드 채팅 이전 질문/답변]\n${histText}` : '',
        `[질문]\n${question}`,
      ].filter(Boolean).join('\n\n');
      const nativeSidePrompt = [
        instruction,
        wsGitSnap,
        selectedText ? `[사용자가 선택한 부분]\n${selectedText}` : '',
        histText ? `[사이드 채팅 이전 질문/답변]\n${histText}` : '',
        `[질문]\n${question}`,
      ].filter(Boolean).join('\n\n');

      const ac = new AbortController();
      const jobId = crypto.randomUUID();
      const termId = String(b.termId || '').trim();
      const historyKey = directKeys(id, termId)[0];
      const isDirect = historyKey && typeof b.callId === 'string' && /^dc-[\w-]{1,80}$/.test(b.callId);
      // No forced timeout on direct @CLI / sidechat calls: let long tasks finish naturally or be stopped via Cancel
      const cliTimeoutMs = 0;
      const safeRm = (file) => {
        if (!file) return;
        try { fs.rmSync(file, { force: true }); } catch {
          const t = setTimeout(() => { try { fs.rmSync(file, { force: true }); } catch {} }, 1500);
          if (typeof t.unref === 'function') t.unref();
        }
      };
      const job = {
        id: jobId,
        historyKey: isDirect ? historyKey : '',
        sessionId: id,
        termId,
        status: 'running',
        startedAt: t0,
        ac,
        cancelled: false,
        agent,
        accountId: resolvedAcc.accountId,
        accountLabel: resolvedAcc.accountLabel,
        model,
        effort: effectiveEffort,
        reply: '',
        error: '',
        ms: 0,
        native: false,
      };
      const persistCall = () => {
        if (!isDirect) return;
        directHistory.save(historyKey, {
          id: b.callId, jobId, sessionId: id, termId, agent, question, accountLabel: job.accountLabel,
          afterIndex: Number.isSafeInteger(b.afterIndex) ? b.afterIndex : -1,
          ...(selectedText && Number.isSafeInteger(b.referenceIndex) && b.referenceIndex > 0
            ? { referenceIndex: b.referenceIndex, referenceText: selectedText } : {}),
          compareId: typeof b.compareId === 'string' && /^cmp-[\w-]{1,80}$/.test(b.compareId) ? b.compareId : '',
          model, effort: effectiveEffort, ts: t0, startedAt: t0, status: job.status,
          reply: job.reply.slice(0, 150000), error: job.error, ms: job.ms,
          ...(job.cancelled && { cancelled: true }),
        });
        hub.publishEvent?.('direct', { sessionId: id, termId });
      };
      hub._sidechatJobs.set(jobId, job);
      try { persistCall(); }
      catch {
        hub._sidechatJobs.delete(jobId);
        send(res, 500, { ok: false, error: '직접 호출 기록을 저장할 수 없습니다.' });
        return true;
      }
      const targetLink = validSessionId(id) ? `session:${id}` : `t:${termId}`;
      const notifyDirect = status => {
        if (isDirect && caller==='user' && !depth) hub.sessionPush?.notify(
          termId ? 'term:'+termId : 'recent:'+id,status,agent);
      };
      overviewStale();
      // Prune only finished jobs older than 15 minutes (never evict still-running jobs)
      for (const [k, v] of hub._sidechatJobs) {
        if (v.status !== 'running' && Date.now() - v.startedAt > 15 * 60_000) hub._sidechatJobs.delete(k);
      }

      const sendSse = (ev, payload) => {
        if (!wantStream || res.writableEnded || res.destroyed) return;
        try { res.write(`event: ${ev}\ndata: ${JSON.stringify(payload)}\n\n`); } catch {}
      };
      let hb = null;
      if (wantStream) {
        req.setTimeout?.(0);
        res.setTimeout?.(0);
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        });
        res.flushHeaders?.();
        sendSse('meta', { jobId, agent, accountId: resolvedAcc.accountId, accountLabel: resolvedAcc.accountLabel, model, effort: effectiveEffort });
        // Keep mobile LTE / Tailscale / proxy HTTP streams alive while CLI thinks
        hb = setInterval(() => {
          if (res.writableEnded || res.destroyed) return clearInterval(hb);
          try { res.write(': ping\n\n'); } catch { clearInterval(hb); }
        }, 3000);
        req.on('close', () => { if (hb) clearInterval(hb); });
      }

      const smart = isDirect && caller === 'user' && !depth
        ? require('./chat-progress-direct').directProgress(hub,{sessionId:id,termId,agent,source:b.callId}) : null;
      const wire = value => smart ? smart.append(value) : value;
      try {
        let reply = '';
        let native = false;
        if (directLocal) {
          reply = await runLocalDirect(hub, directLocal, cwd, prompt, ac.signal, text => {
            if (smart) text = smart.write(text);
            if (!text) return;
            job.reply += text;
            sendSse('delta', { text });
          }, allowReadTools, smart?.instruction);
        } else if (agent === 'gflow') {
          const { runGflowDirect } = require('./gflow-runner');
          const resFlow = await runGflowDirect({
            prompt: question,
            model: model || 'nano2',
            aspect: effectiveEffort || '16:9',
            profile: resolvedAcc.email || '',
            refPaths: Array.isArray(b.attachments) ? b.attachments : [],
            uploadsDir: path.join(baseDir || __dirname, 'uploads'),
            signal: ac.signal,
          });
          reply = resFlow.reply;
        } else if (agent === 'codex') {
          const outFile = path.join(os.tmpdir(), `sidechat-${crypto.randomUUID()}.txt`);
          try {
            const codexSandboxArgs = process.platform === 'win32'
              ? ['--dangerously-bypass-approvals-and-sandbox']
              : ['--sandbox', 'read-only'];
            const { args, cmd } = hub.codexLaunch(['exec', ...codexSandboxArgs, '--skip-git-repo-check', '--ephemeral', '--color', 'never', ...(smart ? ['--json'] : []), ...meArgs, '-o', outFile, '-']);
            const { stdout } = await spawnCli(cmd, args, { cwd, env: cliEnv, timeoutMs: cliTimeoutMs, stdinText: wire(prompt), signal: ac.signal, onStdout: smart?.codex });
            let fileReply = '';
            try { if (fs.existsSync(outFile)) fileReply = fs.readFileSync(outFile, 'utf8').trim(); } catch {}
            reply = fileReply || (smart ? '' : stripAnsi(stdout).trim());
          } finally { safeRm(outFile); }
        } else if (agent === 'agy') {
          const logFile = path.join(os.tmpdir(), `sidechat-agy-${crypto.randomUUID()}.log`);
          let convId = '';
          try {
            const agyPrompt = prompt.length > 14_000 ? `${prompt.slice(0, 14_000)}\n...(truncated)` : prompt;
            const permissionArgs = allowReadTools ? ['--dangerously-skip-permissions'] : [];
            const { stdout } = await spawnCli(hub.agyExe(), ['--mode', 'plan', ...permissionArgs, '--disable-slash-commands', ...meArgs, '--print', wire(agyPrompt), '--output-format', smart ? 'stream-json' : 'json', '--log-file', logFile], { cwd, env: cliEnv, timeoutMs: cliTimeoutMs, signal: ac.signal, onStdout: smart?.agy });
            if (!smart) try {
              const parsed = JSON.parse(stdout.slice(stdout.indexOf('{'), stdout.lastIndexOf('}') + 1));
              convId = parsed.conversation_id || '';
              reply = String(parsed.response || parsed.result || '').trim();
            } catch { reply = stripAnsi(stdout).trim(); }
            if (!convId && hub.readAgySession) {
              try { convId = hub.readAgySession(logFile) || ''; } catch {}
            }
          } finally {
            safeRm(logFile);
            if (convId && hub.deleteCliRecord) {
              try { await hub.deleteCliRecord({ id: convId, agent: 'agy' }, { agyRoots: index.agyRoot }); } catch {}
              try { index.docs?.delete?.(convId); } catch {}
            }
          }
        } else {
          const customAccount = !!(b.account && b.account !== 'default' && b.account !== '__cli__:claude');
          const canNativeClaude = !customAccount && !!(id && validSessionId(id) && (d?.agent || 'claude') === 'claude' && !b.fast);
          const onStdout = (chunk) => {
            const clean = smart ? smart.write(stripAnsi(chunk)) : stripAnsi(chunk);
            if (!clean) return;
            job.reply += clean;
            sendSse('delta', { text: clean });
            if (isDirect && Date.now() - (job.lastUpdate || 0) >= 1500) {
              job.lastUpdate = Date.now();
              hub.publishEvent?.('direct', { sessionId: id, termId });
            }
          };
          const claudeToolArgs = allowReadTools
            ? ['--permission-mode', 'plan', '--allowedTools', 'Read,Grep,Glob,Bash(git status:*),Bash(git diff:*),Bash(git log:*)']
            : ['--tools', ''];
          if (canNativeClaude) {
            try {
              const { stdout } = await spawnCli('claude.exe', ['--resume', id, '--fork-session', '--no-session-persistence', '--print', ...claudeToolArgs, ...meArgs, '--output-format', 'text'], { cwd, env: cliEnv, timeoutMs: cliTimeoutMs, stdinText: wire(nativeSidePrompt), signal: ac.signal, onStdout });
              reply = stripAnsi(stdout).trim();
              native = !!reply;
            } catch {}
          }
          if (!reply) {
            const { stdout } = await spawnCli('claude.exe', ['--print', '--no-session-persistence', ...claudeToolArgs, ...meArgs, '--output-format', 'text'], { cwd, env: cliEnv, timeoutMs: cliTimeoutMs, stdinText: wire(prompt), signal: ac.signal, onStdout });
            reply = stripAnsi(stdout).trim();
          }
        }
        if (job.cancelled || ac.signal.aborted) throw new Error('요청이 중단되었습니다.');
        if (smart) reply = smart.finish(reply);
        job.status = 'done';
        job.reply = reply || '(응답 없음)';
        job.native = native;
        job.ms = Date.now() - t0;
        try { persistCall(); } catch (err) { console.error('Direct call history save failed:', err.code || err.name); }
        if (isDirect) void hub.notifyWebhook?.('직접 호출 완료', targetLink);
        notifyDirect('done');
        overviewStale();
        const resultPayload = {
          ok: true,
          jobId,
          reply: job.reply,
          agent,
          accountId: resolvedAcc.accountId,
          accountLabel: resolvedAcc.accountLabel,
          model,
          effort: effectiveEffort,
          ms: job.ms,
          native,
        };
        if (hb) clearInterval(hb);
        if (wantStream) {
          sendSse('done', resultPayload);
          if (!res.writableEnded) res.end();
        } else {
          send(res, 200, resultPayload);
        }
      } catch (e) {
        if (hb) clearInterval(hb);
        smart?.state(job.cancelled || ac.signal.aborted ? 'stopped' : 'failed');
        const msg = job.cancelled || ac.signal.aborted ? '요청이 중단되었습니다.' : (e.message || '사이드 채팅 응답 생성 실패');
        job.status = 'error';
        job.error = msg;
        job.ms = Date.now() - t0;
        try { persistCall(); } catch (err) { console.error('Direct call history save failed:', err.code || err.name); }
        if (isDirect && !job.cancelled) void hub.notifyWebhook?.('직접 호출 실패', targetLink);
        notifyDirect(job.cancelled || ac.signal.aborted ? 'stopped' : 'failed');
        overviewStale();
        if (wantStream) {
          sendSse('error', { ok: false, error: msg, ms: job.ms });
          if (!res.writableEnded) res.end();
        } else {
          send(res, 502, { ok: false, error: msg, ms: job.ms });
        }
      }
      return true;
    }
    if (p === '/api/search') {
      const q = (url.searchParams.get('q') || '').trim();
      if (!q) { send(res, 200, { sessions: [], screens: [] }); return true; }
      const t0 = Date.now();
      const opts = { role: url.searchParams.get('role') || 'all', includeAuto: url.searchParams.get('auto') === '1', cwd: url.searchParams.get('cwd') || '', agent: url.searchParams.get('agent') || '', hidden: projects.hidden() };
      const session = url.searchParams.get('session');
      if (session) {
        const after = Number(url.searchParams.get('after'));
        if (!validSessionId(session) || !Number.isSafeInteger(after) || after < -1) {
          send(res, 400, {error: '검색 위치가 올바르지 않습니다.'});
          return true;
        }
        Object.assign(opts, { session, after, perSession: 20 });
      }
      const sessions = index.search(q, opts).map((s) => {
        const branch = conversationBranches.branchMetaFor({ sessionId: s.sessionId, lookupTitleFn: (id) => sessionDisplayTitle(id, index.get(id)) });
        return { ...s, title: conversationBranches.getTitle(s.sessionId) || branch?.branchTitle || conversationBranches.baseTitle(s.sessionId, s.title), ...(branch ? { branch } : {}) };
      });
      const screens = url.searchParams.get('screens') === '0' ? [] : await searchScreens(q);
      send(res, 200, { sessions, screens, ms: Date.now() - t0, ready: index.ready, progress: index.progress });
      return true;
    }
    if (p === '/api/console/read') { send(res, 200, await hub.helperCall({ op: 'read', pid: Number(url.searchParams.get('pid')), lines: url.searchParams.get('context') === 'search' ? 2000 : 300 })); return true; }
    if (p === '/api/console/send' && req.method === 'POST') {
      const b = await body(req);
      const pid = Number(b.pid);
      const execution = hub.workspaceExecution;
      const guardFolders = async () => {
        if (!execution) return;
        const managed = [...hub.terms.values()].filter((t) => t.exited === null && t.pid
          && (t.meta?.workspaceFolders || execution.hasContext(execution.forTerm(t))));
        const native = liveSessions().filter((s) => execution.hasContext(execution.native(nativeFolderKey('claude', s.sessionId))));
        if (!managed.length && !native.length) return;
        const result = await hub.helperCall({ op: 'list' });
        if (!Array.isArray(result.consoles)) throw new Error('Could not identify the console processes for folder validation');
        const pids = new Set([pid, ...(result.consoles.find((c) => c.id === pid || c.pids.includes(pid))?.pids || [])]);
        for (const t of managed) if (pids.has(t.pid)) await execution.guardTerm(t);
        for (const s of native) {
          if (pids.has(s.pid) && !managed.some((t) => pids.has(t.pid) && hub.termSessionId(t) === s.sessionId)) {
            await execution.guardNative(nativeFolderKey('claude', s.sessionId));
          }
        }
      };
      const textSubmission = b.submit && typeof b.text === 'string' && b.text.trim() && !b.keys?.length;
      if (b.submit || b.immediate || b.text) hub.consoleInputAt.set(pid, Date.now());
      const call = async (args) => {
        if (args.op === 'send') await guardFolders();
        return hub.helperCall({ pid, ...args });
      };
      const read = async () => {
        const snapshot = await call({ op: 'read', lines: 40 });
        if (snapshot.ok === false || !Array.isArray(snapshot.lines)) throw new Error(snapshot.error || '콘솔 화면을 읽지 못했습니다.');
        const screen = snapshot.lines.join('\n').trimEnd();
        const busy = /esc to (?:cancel|interrupt)|ctrl\+c to (?:cancel|interrupt|stop)/i.test(snapshot.lines.filter((line) => line.trim()).slice(-12).join('\n'));
        const title = snapshot.title || '';
        const codex = /\bcodex\b/i.test(title) || /› Ask Codex to do anything/.test(screen);
        return { screen, busy, title, codex, cursorLine: codex ? snapshot.cursor?.[1] : undefined };
      };
      if ((b.submit || b.immediate) && !b.interactiveReply) {
        if (consoleSubmissions.has(pid)) {
          send(res, 409, { ok: false, error: '터미널 입력을 전송 중입니다.' });
          return true;
        }
        consoleSubmissions.add(pid);
        let smart;
        try {
          const initial = await read();
          const guard = ({ screen }) => {
            const message = submissionBlockMessage(screen);
            if (message) throw new Error(message);
            if (codexHistorySearchActive(screen.split('\n'))) throw new Error('전송 중 CLI 입력창이 기록 검색으로 바뀌었습니다.');
          };
          const write = async (data, key) => {
            if (!key && /[\r\n\t]/.test(data)) throw new Error('여러 줄 또는 탭이 포함된 메시지는 Hub 관리 터미널에서 보내세요.');
            guard(await read());
            const result = await call(key ? { op: 'send', keys: [key] } : { op: 'send', text: data, keys: [] });
            if (!result.ok) throw new Error(result.error || '콘솔에 입력하지 못했습니다.');
          };
          const writeKey = (data) => write(data, Object.keys(PTY_KEYS).find((key) => PTY_KEYS[key] === data));
          const inSearch = codexHistorySearchActive(initial.screen.split('\n'));
          if (inSearch) {
            const result = await call({ op: 'send', keys: ['esc'] });
            if (!result.ok) throw new Error(result.error || '콘솔 기록 검색을 닫지 못했습니다.');
            await hub.sleep(hub.SUBMIT_DELAY);
          } else guard(initial);
          const cli = inSearch || initial.codex ? 'codex'
            : AGY_ALTM_RE.test(initial.screen) || /\b(?:agy|antigravity)\b/i.test(initial.title) ? 'agy'
              : /claude/i.test(initial.title + initial.screen) ? 'claude' : undefined;
          const isAgent = cli || /\bcursor agent\b/i.test(initial.title)
            || composerText(initial.screen, initial.cursorLine) !== null;
          const goalCommand = cli === 'codex' && isCodexGoalCommand(b.text);
          const nativeSlash = isNativeSlash(b) || goalCommand;
          const previous = consoleLastSubmission.get(pid);
          const resend = textSubmission && isAgent && b.resendIfMissing && previous?.text === b.text && previous.title === initial.title;
          if (!resend && textSubmission && cli && !nativeSlash && hub.chatProgress) {
            const live = liveSessions().find(item => item.pid === pid);
            if (live) smart = hub.chatProgress.prepare(null,b.text,cli,{sessionId:live.sessionId});
          }
          const wire = resend ? previous.wire : smart?.text || b.text;
          if (b.immediate && !inSearch && cli && !nativeSlash) {
            const outcome = await dispatchImmediatePrompt({
              cli, isBusy: async () => (await read()).busy,
              readNormLines: async (n) => {
                const view = await read();
                guard(view);
                return view.screen.split('\n').slice(-n).join('\n');
              },
              write: writeKey, sleep: hub.sleep, text: wire, resendIfMissing: b.resendIfMissing,
            });
            if (outcome.handled) { smart?.state(outcome.result?.ok ? 'running' : 'failed'); send(res, 200, outcome.result); return true; }
          }
          if (resend) {
            send(res, 200, { ok:true, alreadyRecognized:true });
            return true;
          }
          if (textSubmission && isAgent) {
            if (nativeSlash && initial.busy && !goalCommand) throw new Error('CLI가 대기 상태일 때 명령어를 실행하세요.');
            consoleLastSubmission.delete(pid);
            await submitPrompt({
              text: wire, read, guard, waitFor: hub.waitFor, sleep: hub.sleep,
              write: (data) => data === PTY_KEYS.enter || b.immediate && [PTY_KEYS.tab, PTY_KEYS['alt+m']].includes(data)
                ? writeKey(data) : write(data),
              delay: hub.consoleSubmitDelay(wire), pasteMarker: cli, nativeSlash,
              queueKey: ({ busy, screen }) => b.immediate && cli === 'codex' && busy && /tab to (?:queue|steer)/i.test(screen) ? PTY_KEYS.tab : '',
              flushQueue: b.immediate && cli === 'agy' ? flushNewAgyQueue : undefined,
              started: (view, baseline) => (cli === 'agy' && agyQueuedPromptAdded(view.screen, baseline.screen, wire))
                || (cli === 'codex' && codexQueuedPromptAdded(view.screen, baseline.screen, wire))
                || (!baseline.busy && view.busy && view.screen !== baseline.screen),
            });
            smart?.state('running');
            consoleLastSubmission.set(pid, { text: b.text, wire, title: initial.title });
            send(res, 200, { ok: true, immediate: !!b.immediate });
            return true;
          }
          consoleLastSubmission.delete(pid);
          if (b.text || b.keys?.length) {
            const result = await call({ op: 'send', text: b.text || '', keys: b.keys || [] });
            if (!result.ok) throw new Error(result.error || '콘솔에 입력하지 못했습니다.');
          }
          if (b.submit) {
            await hub.sleep(hub.consoleSubmitDelay(b.text));
            await writeKey(PTY_KEYS.enter);
          }
          send(res, 200, { ok: true });
        } catch (e) {
          smart?.state('failed');
          if (e instanceof WorkspaceError) throw e;
          send(res, 409, { ok: false, error: e.message });
        } finally {
          consoleSubmissions.delete(pid);
        }
        return true;
      }
      if (b.text || b.keys?.length) consoleLastSubmission.delete(pid);
      const r = await call({ op: 'send', text: b.text || '', keys: b.keys || [] });
      send(res, 200, r);
      return true;
    }
    if (p === '/api/console/focus' && req.method === 'POST') { const b = await body(req); send(res, 200, await hub.helperCall({ op: 'focus', pid: Number(b.pid) })); return true; }
    if (p === '/api/term/read') {
      const t = hub.terms.get(url.searchParams.get('id') || '');
      const lines = Number(url.searchParams.get('lines') || 60);
      const info = t && hub.termInfo(t);
      if (t) require('./term-interruption').observeInterrupt(t, info);
      send(res, t ? 200 : 404, t ? { ok: true, ...info, lines: hub.readTerm(t, lines),
        ...(url.searchParams.get('input') === '1' && hub.readTermForInput && { inputLines: hub.readTermForInput(t, lines) }),
      } : { ok: false, error: 'no such terminal' });
      return true;
    }
    if (p === '/api/term/stream' && req.method === 'GET') {
      const t = hub.terms.get(url.searchParams.get('id') || '');
      if (!t) { send(res, 404, { ok: false, error: 'no such terminal' }); return true; }
      if (url.searchParams.get('hidden') !== '1') {
        t.lastHttpViewerAt = Date.now();
        useTermScreen(t, t.lastHttpViewerAt);
      }
      const end = t.outputEnd ?? t.buf.length;
      const start = end - t.buf.length;
      const [generation, savedOffset] = (url.searchParams.get('cursor') || '').split(':');
      const offset = Number(savedOffset);
      const reset = generation !== buildId || !Number.isSafeInteger(offset) || offset < start || offset > end;
      send(res, 200, { ok: true, data: t.buf.slice(reset ? 0 : offset - start),
        cursor: `${buildId}:${end}`, reset, exited: t.exited, cols: t.cols, rows: t.rows });
      return true;
    }
    if (p === '/api/term/stream' && req.method === 'POST') {
      const b = await body(req), t = hub.terms.get(String(b.id));
      if (!t || t.exited !== null) { send(res, 404, { ok: false, error: 'no such running terminal' }); return true; }
      if (Number.isInteger(b.cols) && Number.isInteger(b.rows) && b.cols > 0 && b.cols <= 1000 && b.rows > 0 && b.rows <= 1000) {
        hub.resizeTerm(t, b.cols, b.rows);
        send(res, 200, { ok: true });
      } else {
        const ok = await hub.writeInteractiveTerm(t, b.data);
        send(res, ok ? 200 : 409, ok ? { ok: true } : { ok: false, error: '터미널에 키 입력을 전달하지 못했습니다.' });
      }
      return true;
    }
    if (p === '/api/term/windows') {
      const id = url.searchParams.get('id') || '', pidParam = Number(url.searchParams.get('pid') || 0);
      const sid = url.searchParams.get('sid') || '';
      const showAll = url.searchParams.get('all') === '1';
      const scoped = !!(id || sid || pidParam > 0);
      const t = id ? hub.terms.get(id) : null;
      const termPidSet = new Set();
      if (t?.exited === null) {
        if (t.pid) termPidSet.add(t.pid);
        if (t.proc?.pid) termPidSet.add(t.proc.pid);
      }
      if (pidParam > 0 && req.method !== 'POST') termPidSet.add(pidParam);
      const tSid = (t && hub.termSessionId?.(t)) || sid;
      if (tSid) {
        for (const ls of hub.liveSessions?.() || []) {
          if (ls?.sessionId === tSid && ls?.pid) termPidSet.add(ls.pid);
        }
      }
      const children = [...hub.terms.values()].filter((child) => {
        if (child === t || child.exited !== null || hub.agentOf?.(child)) return false;
        const owner = child.meta?.windowParent;
        return owner ? (id && owner.termId === id) || (tSid && owner.sessionId === tSid)
          : id && String(child.meta?.parentTermId || '') === id;
      });
      for (const child of children) {
        if (child.pid) termPidSet.add(child.pid);
        if (child.proc?.pid) termPidSet.add(child.proc.pid);
      }
      if (req.method === 'POST') {
        const b = await body(req);
        if (b.termId != null) {
          const child = children.find(term => String(term.id) === String(b.termId));
          if (!child) { send(res, 404, { ok: false, error: '이 세션에 연결된 터미널을 찾을 수 없습니다.' }); return true; }
          hub.forgetTerm(child);
          overviewStale();
          send(res, 200, { ok: true, closeRequested: true });
          return true;
        }
        if (!termPidSet.size || !Number.isSafeInteger(b.hwnd) || b.hwnd <= 0
          || !Number.isSafeInteger(b.pid) || b.pid <= 0) {
          send(res, 400, { ok: false, error: '종료할 창의 세션과 창 정보를 확인할 수 없습니다.' });
          return true;
        }
        const r = await hub.helperCall({ op: 'close_window', hwnd: b.hwnd, pid: b.pid, term_pids: [...termPidSet] });
        send(res, r.ok ? 200 : 409, { ...r, closeRequested: !!r.ok });
        return true;
      }
      const pidSet = new Set(termPidSet);
      const ptyHostPid = hub.getPtyHostPid?.();
      if (ptyHostPid) pidSet.add(ptyHostPid);
      pidSet.add(process.pid);
      for (const tm of hub.terms.values()) {
        if (tm.exited === null) {
          if (tm.pid) pidSet.add(tm.pid);
          if (tm.proc?.pid) pidSet.add(tm.proc.pid);
        }
      }
      const r = await hub.helperCall({ op: 'list_windows', term_pids: [...termPidSet], pids: [...pidSet], all: !scoped && showAll, include_browsers: !scoped, linked_only: scoped });
      const terminals = children.map(hub.termInfo);
      const windows = (r.windows || []).filter(w => !scoped || w.linked);
      send(res, 200, { ok: r.ok !== false, windows, terminals, error: r.error || null });
      return true;
    }
    if (p === '/api/window/shot') {
      const hwnd = Number(url.searchParams.get('hwnd') || 0), maxWidth = Number(url.searchParams.get('w') || 900);
      if (!hwnd) { send(res, 400, { ok: false, error: 'hwnd가 필요합니다.' }); return true; }
      const r = await hub.helperCall({ op: 'capture_window', hwnd, max_width: maxWidth });
      if (!r.ok || !r.png) { send(res, r.minimized ? 409 : 404, { ok: false, minimized: !!r.minimized, error: r.error || '창을 캡처하지 못했습니다.' }); return true; }
      const buf = Buffer.from(r.png, 'base64');
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store, no-cache, must-revalidate, max-age=0', 'content-length': buf.length });
      res.end(buf);
      return true;
    }
    if (p === '/api/window/focus' && req.method === 'POST') {
      const b = await body(req); const hwnd = Number(b.hwnd || 0);
      send(res, hwnd ? 200 : 400, hwnd ? await hub.helperCall({ op: 'focus_window', hwnd }) : { ok: false, error: 'hwnd가 필요합니다.' });
      return true;
    }
    if (p === '/api/projects/task-reply' && ['GET', 'POST'].includes(req.method)) {
      await projectReply(req, res, url, body, send);
      return true;
    }
    if (p === '/api/term/chat-queue' && ['GET', 'POST'].includes(req.method)) {
      const input = req.method === 'POST' ? await body(req) : null;
      const id = input?.termId ?? url.searchParams.get('term');
      const term = hub.terms.get(String(id));
      if (!term) { send(res, 404, { error: '대기열을 찾을 수 없습니다.' }); return true; }
      try {
        let recoveredTerm;
        if (input?.action === 'recover') {
          recoveredTerm = await queuedChat.recover(term, input.id, async (resume, text) => {
            const launch = {
              kind: 'codex', resume, failedTermId: term.id, cwd: term.cwd, recoverFollowUp: text,
              model: term.meta?.model, effort: term.meta?.effort, account: term.meta?.account?.id,
            };
            let result;
            await handleStartOrNewTerm('/api/term/new', req, res, async () => launch, (_res, _status, payload) => { result = payload; });
            if (!result?.recovered || !result.id) throw Object.assign(
              new Error(result?.error || '복구 세션으로 전송하지 못했습니다.'), { delivery: result?.delivery });
            return result;
          });
        } else if (input) await queuedChat.resolve(term, input.id, input.action, input.expectedState);
        const view = await queuedChat.details(term);
        res?.setHeader?.('Cache-Control', 'no-store');
        send(res, 200, { ok: true, ...view, ...(recoveredTerm && { recoveredTerm }) });
      } catch (error) {
        send(res, 409, { ok: false, error: error.message });
      }
      return true;
    }
    if (p === '/api/term/send-trace' && req.method === 'GET') {
      const id = url.searchParams.get('id') || '';
      const term = hub.terms.get(id);
      const rows = terminalTrace.list(id, term?.lastOutputAt);
      send(res, 200, { rows });
      return true;
    }
    if (p === '/api/term/delivery' && req.method === 'POST') {
      const [status,payload]=await receiveOnce(await body(req));
      send(res,status,payload);
      return true;
    }
    if (p === '/api/term/send' && req.method === 'POST') {
      const b = await body(req);
      if (b.deliveryId !== undefined) {
        const [status, payload] = await receiveOnce(b, async () => {
          let result;
          await deliverInput(b, (_res, code, data) => { result = [code, data]; });
          return result;
        });
        send(res, status, payload);
        return true;
      }
      return deliverInput(b, send);
    }
    async function deliverInput(b, send) {
      const lease = {};
      try { return await deliver(b, send, lease); }
      finally { lease.release?.(); }
    }
    async function deliver(b, send, lease) {
      const t = hub.terms.get(String(b.id));
      const mark = terminalTrace.begin(String(b.id), b.keys?.length ? 'keys' : 'message');
      mark('received');
      const respond = send;
      let smart;
      send = (response, status, payload) => {
        if (payload?.ok && !payload.queued && lease.accept) {
          try { lease.accept(); }
          catch (error) { console.warn('[project-terminal-resume]', error.code || error.name); }
        }
        smart?.state(payload?.ok ? 'running' : payload?.delivery === 'unconfirmed' ? 'reconnecting' : 'failed',{deliveryFailed:!payload?.ok});
        mark(payload?.queued ? 'queued' : payload?.ok ? 'accepted' : 'blocked', {
          status, ...(typeof payload?.delivery === 'string' && { delivery: payload.delivery }),
          ...(typeof payload?.code === 'string' && /^[\w-]{1,80}$/.test(payload.code) && { code: payload.code }),
        });
        return respond(response, status, payload);
      };
      if (!t || t.exited !== null) {
        const failure = t && codexResumeFailure(hub, t);
        send(res, failure ? 409 : 404, { ok: false, error: failure || 'no such running terminal', delivery: 'not-sent', code: failure ? MISSING_SOURCE : 'TERMINAL_EXITED' });
        return true;
      }
      const startedAt = t.startedAt || t.meta?.spawnedAt || 0;
      if (b.expectedStartedAt && b.expectedStartedAt !== startedAt) {
        send(res, 409, { ok: false, code: 'TERMINAL_CHANGED', delivery: 'not-sent', error: '선택한 터미널이 바뀌었습니다. 대화에서 연결을 다시 확인하세요.' });
        return true;
      }
      if (b.keys !== undefined && (!Array.isArray(b.keys) || b.keys.length > 32 || b.keys.some(key => typeof key !== 'string' || !Object.hasOwn(PTY_KEYS, key)))) {
        send(res, 400, { ok: false, delivery: 'not-sent', error: '지원하지 않는 터미널 키입니다.' }); return true;
      }
      mark('terminal-found');
      try { await hub.workspaceExecution?.guardTerm(t); }
      catch (error) {
        if (!(error instanceof WorkspaceError)) throw error;
        send(res, error.status, { ...workspaceFailure(error, req), delivery: 'not-sent' });
        return true;
      }
      mark('workspace-ok');
      const agent = hub.agentOf?.(t) || (hub.isCodexTerm?.(t) ? 'codex' : hub.isAgyTerm?.(t) ? 'agy' : null);
      const nativeSlash = isNativeSlash(b) || (agent === 'codex' && isCodexGoalCommand(b.text));
      const queueAllowed = b.queueIfBusy === true && !b.immediate && b.submit && !nativeSlash
        && !b.keys?.length && typeof b.text === 'string' && b.text.trim() && hub.isCodexTerm?.(t);
      const queuePrompt = queueAllowed ? prepareProjectPrompt(baseDir, b.text, t.meta?.cmd, true) : b.text;
      const inputInFlight = () => t._promptSubmission || t._projectDispatchPending || t._queuedChatSubmitting || t._projectSlot;
      const mustWait = () => {
        if (!queueAllowed) return false;
        const [first] = queuedChat.items(t);
        return b.defer === true || inputInFlight() || (first && !first.state && !first.sending);
      };
      const enqueueChat = async () => {
        try {
          const item = await queuedChat.enqueue(t, b.text, queuePrompt, !!b.resendIfMissing,
            terminalResume.followup(hub, t, projectAccountKey));
          send(res, 200, { ok: true, queued: true, queueId: item.id, queueState: item.state || 'queued' });
        } catch (error) {
          if (error instanceof WorkspaceError) throw error;
          const failure = t.exited !== null && codexResumeFailure(hub, t);
          send(res, 409, { ok: false, error: failure || error.message, delivery: 'not-sent',
            code: failure ? MISSING_SOURCE : t.exited !== null ? 'TERMINAL_EXITED' : error.code });
        }
        return true;
      };
      if (mustWait()) return enqueueChat();
      const keyDuringSend = b.keys?.some(key => key !== 'esc' && key !== 'ctrl+c');
      if (inputInFlight() && (b.text || b.immediate || b.submit || keyDuringSend)) {
        send(res, 409, { ok: false, error: '터미널 입력을 전송 중입니다.', delivery: 'not-sent' }); return true;
      }
      if (b.waitForReady === true && b.submit && typeof b.text === 'string' && b.text.trim()) {
        try {
          const trustStartupHooks = !t.meta?.remoteRun && (b.trustStartupHooks ?? t.meta?.trustStartupHooks) === true;
          await waitForTerminalInput(hub, t, queueAllowed ? 5000 : undefined, { trustStartupHooks });
        }
        catch (error) {
          if (error instanceof WorkspaceError) throw error;
          if (queueAllowed && !error.code && t.exited === null) return enqueueChat();
          send(res, 409, { ok: false, error: error.message, delivery: 'not-sent', code: error.code }); return true;
        }
      }
      if (queueAllowed) await repairRestoredTerminalInput(hub, t);
      const retryEntry = b.resendIfMissing ? { prompt: queuePrompt, retry: true } : undefined;
      if (mustWait() || (queueAllowed && queuedChat.inputBlock(t, retryEntry))) return enqueueChat();
      if (b.submit || b.immediate || b.text) {
        const screen = hub.readTermForInput ? hub.readTermForInput(t, 40).join('\n') : hub.readTerm(t, 12).join('\n');
        const block = sessionStartupBlock(stripAnsi?.(screen) || screen);
        const confirmation = !(b.interactiveReply && (block === 'permission' || block === 'confirmation'))
          ? terminalConfirmationMessage(block) : '';
        if (confirmation) {
          if (queueAllowed && ['confirmation', 'permission', 'folder-trust', 'copy-mode'].includes(block)) return enqueueChat();
          send(res, 409, { ok: false, error: confirmation, delivery: 'not-sent' }); return true;
        }
      }
      if ((b.submit || b.immediate) && !nativeSlash && !terminalResume.reserve(hub, t, lease)) {
        if (queueAllowed) return enqueueChat();
        send(res, 409, { ok: false, delivery: 'not-sent', code: 'PROJECT_CAPACITY',
          error: '동시 실행 한도 대기 중입니다. 빈자리가 생기면 다시 시도하세요.' });
        return true;
      }
      if (b.keys?.length) {
        t._interactiveInputSeq = (t._interactiveInputSeq || 0) + 1;
        if (t.meta?.projectAutoClose) hub.touchUserInput(t);
      }
      if (b.submit || b.immediate || b.text) hub.touchUserInput(t);
      const inHistorySearch = (b.immediate || (b.submit && b.text)) && hub.isCodexTerm(t)
        && codexHistorySearchActive(hub.readTerm(t, 5));
      if (inHistorySearch) {
        const result = await t.proc.write(PTY_KEYS.esc);
        if (result?.guardError) throw result.guardError;
        await hub.sleep(hub.SUBMIT_DELAY);
      }
      const originalText = b.text;
      if (agent === 'codex' && b.submit && !nativeSlash && typeof b.text === 'string') {
        b.text = queueAllowed ? queuePrompt : prepareProjectPrompt(baseDir, b.text, t.meta?.cmd, true);
      } else if (agent === 'agy' && b.submit && !nativeSlash && !b.keys?.length && typeof b.text === 'string') {
        b.text = prepareAgyPrompt(baseDir, b.text, t.meta?.cmd);
      }
      const delivery = b.text !== originalText ? { submittedText: b.text } : {};
      if (originalText?.length >= 24000) delivery.promptDigest = fingerprint(originalText);
      if (agent && b.submit && !nativeSlash && !b.interactiveReply && !b.keys?.length && typeof b.text === 'string' && b.text.trim()) {
        smart = hub.chatProgress?.prepare(t,b.text,agent,{source:b.deliveryId,resend:b.resendIfMissing});
      }
      if (b.immediate && !inHistorySearch && agent && !nativeSlash) {
        const inputSeq = t._interactiveInputSeq;
        const read = (n) => {
          if (t.exited !== null || t._interactiveInputSeq !== inputSeq) throw new Error('전송 중 터미널 입력 상태가 바뀌었습니다.');
          const raw = hub.readTerm(t, 40).join('\n');
          const screen = stripAnsi?.(raw) || raw;
          const message = submissionBlockMessage(screen);
          if (message) throw new Error(message);
          if (codexHistorySearchActive(screen.split('\n'))) throw new Error('전송 중 CLI 입력창이 기록 검색으로 바뀌었습니다.');
          return screen.trimEnd().split('\n').slice(-n).join('\n');
        };
        t._promptSubmission = true;
        try {
          const outcome = await dispatchImmediatePrompt({
            cli: agent, isBusy: () => (agent === 'codex' ? hub.codexStatus?.(t) : agent === 'agy' ? hub.agyStatus?.(t) : hub.claudeStatus?.(t)) === 'busy',
            readNormLines: read,
            write: async (data) => {
              read(40);
              const result = await t.proc.write(data);
              if (result?.guardError) throw result.guardError;
              if (!result?.ok) throw new Error(result?.error || '터미널 입력을 확인하지 못했습니다.');
            },
            sleep: hub.sleep, text: smart?.text || b.text, resendIfMissing: b.resendIfMissing,
          });
          if (outcome.handled) { send(res, 200, { ...outcome.result, ...delivery }); return true; }
        } catch (e) {
          if (e instanceof WorkspaceError) throw e;
          send(res, 409, { ok: false, error: e.message });
          return true;
        } finally {
          t._promptSubmission = false;
        }
      }
      if (b.submit && typeof b.text === 'string' && b.text.trim() && !b.keys?.length && agent && !b.interactiveReply) {
        if (!nativeSlash) await savePromptCheckpoint(t, b.text);
        try {
          await dispatchTerminalPrompt(hub, t, smart?.text || b.text, { cli: agent, nativeSlash, immediate: b.immediate, onDeliveryStage: mark,
            resend: b.resendIfMissing, preparedPrompt: b.text !== originalText,
            repeatSubmit: false, dedupeConfirmed: true });
          send(res, 200, { ok: true, immediate: !!b.immediate, ...delivery });
        } catch (e) {
          if (e instanceof WorkspaceError) throw e;
          send(res, 409, { ok: false, error: e.message, code: e.code, ...(e.delivery ? { delivery: e.delivery } : {}) });
        }
        return true;
      }
      const writeInput = async (input) => {
        const interrupted = require('./term-interruption').interruptWrite(hub,t,input);
        hub.termMonitor?.onInput(t, input);
        const result = await t.proc.write(input);
        if (result?.guardError) throw result.guardError;
        if (!result?.ok) throw new Error(result?.error || '터미널 입력을 확인하지 못했습니다.');
        interrupted?.();
        mark('pty-write');
        if (input === '\x03') t._subagentsInterruptedAt = Date.now();
      };
      try {
        if (b.text) {
          t._pendingPromptDraft = undefined;
          const text = b.submit && /[\r\n]/.test(b.text) ? `\x1b[200~${b.text.replace(/\r\n/g, '\n')}\x1b[201~` : b.text;
          await writeInput(text);
        }
        for (const k of b.keys || []) {
          if (!(k in PTY_KEYS)) { send(res, 400, { ok: false, error: `unknown key ${k}; one of ${Object.keys(PTY_KEYS)}` }); return true; }
          await writeInput(PTY_KEYS[k]);
        }
        if (b.submit) {
          await hub.sleep(hub.SUBMIT_DELAY + Math.min(3000, (b.text?.length || 0) * 2));
          await writeInput('\r');
        }
      } catch (e) {
        if (e instanceof WorkspaceError) throw e;
        send(res, 409, { ok: false, error: e.message }); return true;
      }
      send(res, 200, { ok: true, immediate: !!b.immediate });
      return true;
    }
    if (p === '/api/term/external' && req.method === 'POST') {
      const b = await body(req); const d = b.resume ? index.get(b.resume) : null;
      const cwd = b.cwd || d?.cwd || os.homedir(), kind = b.kind || d?.agent || 'claude', yolo = b.skipPermissions !== false;
      if (b.folders !== undefined) throw unsupported();
      const execution = hub.workspaceExecution;
      await execution?.plan({ source: execution.native(nativeFolderKey(d?.agent || kind, b.resume)), external: true });
      let cmd, args = [];
      if (kind === 'codex') ({ cmd, args } = hub.codexLaunch([...(yolo ? ['--dangerously-bypass-approvals-and-sandbox'] : []), ...cliModelEffortArgs('codex', b.model, b.effort), ...(b.resume ? ['resume', b.resume] : [])]));
      else if (kind === 'agy') { cmd = hub.agyExe(); if (b.resume) args.push('--conversation', b.resume); if (yolo) args.push('--dangerously-skip-permissions'); args.push(...cliModelEffortArgs('agy', b.model, b.effort)); }
      else if (kind === 'cursor') { const ca = [config.cursorAgent, path.join(os.homedir(), 'AppData', 'Local', 'cursor-agent', 'cursor-agent.cmd')].find((f) => f && fs.existsSync(f)) || 'cursor-agent.cmd'; cmd = 'cmd.exe'; args = ['/c', ca, ...(b.resume ? ['--resume', b.resume] : [])]; }
      else {
        let shell;
        try { shell = await systemShell(kind); }
        catch (e) { send(res, 400, { error: e.message }); return true; }
        if (shell) ({ cmd, args } = shell);
        else { cmd = 'claude.exe'; if (b.resume) args.push('--resume', b.resume); if (yolo) args.push('--dangerously-skip-permissions'); args.push(...cliModelEffortArgs('claude', b.model, b.effort)); }
      }
      send(res, 200, hub.launchExternalWindow({ cwd, title: `${kind} ${b.resume ? b.resume.slice(0, 8) : ''}`.trim(), cmd, args, openMode: b.openMode || 'external', admin: !!b.admin }));
      return true;
    }
    if (p === '/api/projects/improvement' && req.method === 'POST') {
      const { status, result } = await hub.submitProjectImprovement(await body(req));
      send(res, status, result);
      return true;
    }
    if (['/api/term/new', '/api/term/launch', '/api/projects/start'].includes(p) && req.method === 'POST') {
      const draft = await body(req);
      if (p === '/api/projects/start') await startProjectTask(req, res, draft, send);
      else if (p === '/api/term/launch' || draft.launchId !== undefined) {
        const start = async launchStamp => {
          let result;
          await handleStartOrNewTerm(p, req, res, async () => draft,
            (_, code, payload) => { result = [code, payload]; }, { launchStamp });
          return result;
        };
        const [code, payload] = await launchOnce(draft, p === '/api/term/new' ? start : null, local(req));
        send(res, code, payload);
      } else await handleStartOrNewTerm(p, req, res, async () => draft, send);
      return true;
    }
    if (p === '/api/term/remote-reattach' && req.method === 'POST') {
      const { id } = await body(req);
      const term = hub.terms.get(String(id));
      const remoteRun = term?.meta?.remoteRun;
      if (!remoteRun?.tmuxSession || !hub.remoteCli) { send(res, 404, { error: '다시 연결할 원격 작업을 찾을 수 없습니다.' }); return true; }
      const attached = () => [...hub.terms.values()].find(entry => entry.exited === null &&
        entry.meta?.remoteRun?.hostId === remoteRun.hostId && entry.meta.remoteRun.tmuxSession === remoteRun.tmuxSession);
      const current = attached();
      if (current) { send(res, 200, { id: current.id }); return true; }
      try {
        const config = await hub.remoteCli.reattach(remoteRun);
        const existing = attached();
        if (existing) { send(res, 200, { id: existing.id }); return true; }
        const t = hub.createTerm({ ...config, cwd: os.homedir(), title: term.title,
          account: term.account, agent: remoteRun.cli, remoteRun });
        const spawn = await t.spawnResult;
        if (!spawn || spawn.error) {
          hub.terms.delete(t.id);
          send(res, 502, { error: '원격 세션 연결용 터미널을 열 수 없습니다.' }); return true;
        }
        overviewStale();
        send(res, 200, { id: t.id });
      } catch (error) { send(res, error.status || 502, { error: error.status ? error.message : '원격 세션 연결에 실패했습니다.' }); }
      return true;
    }
    if (p === '/api/term/dedupe' && req.method === 'POST') {
      const removed = hub.dedupeTermsBySession();
      await hub.saveTermsState(); overviewStale();
      send(res, 200, { ok: true, removed });
      return true;
    }
    if (p === '/api/term/discard-unused' && req.method === 'POST') {
      const b = await body(req);
      send(res, 200, { ok: true, removed: discardUnusedProjectTerm(hub.terms.get(String(b.id))) });
      return true;
    }
    if (p === '/api/term/children' && req.method === 'GET') {
      const id = String(url.searchParams.get('id') || '').trim();
      const t = hub.terms.get(id);
      if (!t || !t.pid || t.exited !== null) {
        send(res, 200, { ok: true, id, title: t ? (hub.termInfo(t)?.title || `t:${id}`) : '', pid: t?.pid || 0, children: [], groups: [] });
        return true;
      }
      const { listTermChildProcesses } = require('./session-group-metrics');
      const data = await listTermChildProcesses(t.pid).catch(() => ({ children: [], groups: [] }));
      send(res, 200, { ok: true, id: t.id, title: hub.termInfo(t)?.title || `t:${t.id}`, pid: t.pid, ...data });
      return true;
    }
    if (p === '/api/term/hibernate' && req.method === 'POST') {
      const b = await body(req);
      const t = hub.terms.get(String(b.id));
      const ok = hub.supportsHibernation() && await hibernateTerm(hub, t, b.startedAt);
      if (!ok) send(res, 409, { error: '절전하지 못했습니다. 세션이 유휴 상태인지, 배경·예약 작업이나 입력 초안이 남아 있는지 확인하세요.' });
      else {
        const groups = hub.loadSessionGroups();
        const group = groups.assignments[`term:${t.id}`];
        const key = `sid:${t.meta.hibernation.sessionId}`;
        if (group && !groups.assignments[key]) {
          groups.assignments[key] = group;
          hub.saveSessionGroups(groups);
        }
        await hub.saveTermsState();
        overviewStale();
        send(res, 200, { ok: true });
      }
      return true;
    }
    if (p === '/api/term/wake' && req.method === 'POST') {
      const b = await body(req);
      const t = hub.terms.get(String(b.id));
      const sid = t?.meta.hibernation?.sessionId;
      const kind = t && hub.agentOf(t);
      const account = t?.account?.id || 'default';
      if (!sid || t.exited !== 0 || t._waking || !hasNativeRecord(hub, kind, sid) || !fs.existsSync(t.cwd)) {
        send(res, 409, { error: '재개할 세션의 상태, 대화 기록 또는 작업 폴더를 확인하세요.' });
        return true;
      }
      if (kind === 'agy' && account.startsWith('agyswap:') && !hub.agySwap.getFast().accounts?.some(a => a.active && a.id === account)) {
        send(res, 409, { error: '이 세션을 사용했던 Antigravity 계정으로 전환한 후 재개하세요.' });
        return true;
      }
      t._waking = true;
      try {
        const existing = [...hub.terms.values()].find(other => other.exited === null && hub.termSessionId(other) === sid);
        let result = existing && hub.termInfo(existing);
        if (!result) {
          const launch = { kind, resume: sid, cwd: t.cwd, title: t.title, model: t.meta.model, effort: t.meta.effort,
            account: account.startsWith('agyswap:') ? 'agy-cli' : account,
            skipPermissions: t.args.some(arg => /^--dangerously-(?:skip-permissions|bypass-approvals-and-sandbox)$/.test(arg)) };
          await handleStartOrNewTerm('/api/term/new', req, res, async () => launch, (_res, _status, payload) => { result = payload; });
        }
        const resumed = result?.id && hub.terms.get(String(result.id));
        if (!resumed) {
          send(res, 409, { error: result?.error || '세션을 다시 열지 못했습니다.' });
          return true;
        }
        try { await waitForTerminalInput(hub, resumed, 10000); }
        catch (error) {
          send(res, 409, { error: error.message });
          return true;
        }
        hub.forgetTerm(t);
        await hub.saveTermsState();
        overviewStale();
        send(res, 200, { ok: true, id: resumed.id });
      } finally {
        t._waking = false;
      }
      return true;
    }
    if ((p === '/api/term/close' || p === '/api/term/cleanup') && req.method === 'POST') {
      const b = await body(req); const t = hub.terms.get(String(b.id));
      const deleteId = p === '/api/term/close' && b.deleteSessionId;
      if (t?.closingWithRecord) { send(res, 409, { error: '이미 터미널 종료를 처리하고 있습니다.' }); return true; }
      const linkedRecord = term => hub.termSessionId(term) || hub.termDocOf?.(term)?.id;
      const sharedRecord = () => [...hub.terms.values()].some(other => other !== t && other.exited === null && linkedRecord(other) === deleteId);
      if (deleteId && (!t || t.meta?.operator || !validNativeRecordId(deleteId) || linkedRecord(t) !== deleteId || sharedRecord())) {
        send(res, 409, { error: '삭제할 대화가 이 터미널에 연결되어 있는지 확인할 수 없습니다.' }); return true;
      }
      let hostPid;
      if (deleteId && t.exited === null) {
        const host = await hub.ptyCall('/info').catch(() => null);
        const owned = host?.pid === hub.getPtyHostPid() && host?.terms?.find(term => term.id === t.id);
        if (!owned || hub.terms.get(t.id) !== t || linkedRecord(t) !== deleteId || (t.ptyPid && owned.pid !== t.ptyPid) ||
            !Number.isSafeInteger(owned.pid) || owned.pid <= 0) {
          send(res, 409, { error: '삭제할 터미널의 종료 대상을 확인할 수 없습니다.' }); return true;
        }
        if (owned.exited === null) hostPid = owned.pid;
      }
      if (p === '/api/term/cleanup') {
        const allowed = b.cleanup === 'dormant' ? await canCloseDormantTerm(hub, t, b.startedAt).catch(() => false)
          : b.cleanup === 'exited' && t && t.exited !== null && !t.meta.hibernation;
        if (!allowed) { send(res, 409, { ok: false, skipped: true }); return true; }
      }
      if (t) {
        const pt = t.meta?.projectTask;
        if (pt && ![...hub.terms.values()].some((other) => other !== t && other.exited === null
          && other.meta?.projectTask?.projectId === pt.projectId && other.meta.projectTask.taskId === pt.taskId
          && (other._projectDispatchPending || other._projectDispatchedAt))) {
          const project = projects.list().find((x) => x.id === pt.projectId);
          if (project?.tasks.some((x) => x.id === pt.taskId && x.stage === 'doing')) {
            projects.save({ ...project, tasks: project.tasks.map((x) => x.id === pt.taskId ? { ...x, reviewPaused: true } : x) });
          }
        }
        hub.rememberProjectTerm(t);
        const keepChildren = b.killChildren === false;
        const killPids = Array.isArray(b.killPids) ? b.killPids : null;
        if (!keepChildren && killPids && killPids.length) {
          const { killProcessTrees } = require('./session-group-metrics');
          await killProcessTrees(killPids, { protectedPids: [process.pid, hub.getPtyHostPid?.()].filter(Boolean) }).catch(() => {});
        }
        if (deleteId) {
          if (t.closingWithRecord || hub.terms.get(t.id) !== t || linkedRecord(t) !== deleteId) {
            send(res, 409, { error: '이미 터미널 종료를 처리하고 있습니다.' }); return true;
          }
          t.closingWithRecord = true;
          let closed;
          try { closed = await hub.forgetTerm(t, { keepChildren, waitForHost: true }); }
          finally { t.closingWithRecord = false; }
          if (!closed?.ok) { send(res, 503, { error: '터미널 호스트에서 종료를 확인하지 못했습니다.' }); return true; }
          overviewStale();
          const knownPids = [...new Set([hostPid, t.pid].filter(pid => Number.isSafeInteger(pid) && pid > 0))];
          if ((hostPid && !(await hub.waitFor(() => knownPids.every(pid => !hub.pidAlive(pid)), 3500, 100))) || sharedRecord() ||
              (claudeDir && liveSessionsNow().some(session => session.sessionId === deleteId))) {
            send(res, 200, { ok: true, historyError: '대화를 사용하는 프로세스가 남아 있어 기록을 보존했습니다.' }); return true;
          }
          try {
            const removed = await hub.eraseSingleRecord(deleteId);
            hub.chatProgress?.drop(deleteId);
            if (!removed) { send(res, 200, { ok: true, historyError: '삭제할 CLI 원본 기록을 찾을 수 없습니다.' }); return true; }
            send(res, 200, { ok: true, deletedSessionId: deleteId });
          } catch (error) { send(res, 200, { ok: true, historyError: error.message }); }
          return true;
        }
        hub.forgetTerm(t, { keepChildren });
        if (typeof hub.refreshIndex === 'function') Promise.resolve(hub.refreshIndex()).catch(() => {});
        overviewStale();
      }
      send(res, 200, { ok: true });
      return true;
    }

    if (p === '/api/hooks/events' && req.method === 'GET') {
      const termId = url.searchParams.get('termId') || '';
      const sessionId = url.searchParams.get('sessionId') || '';
      send(res, 200, hub.toolHooks ? hub.toolHooks.getEvents({ termId, sessionId }) : { ok: true, source: 'none', rawCount: 0, events: [] });
      return true;
    }
    if (p === '/api/hooks/event' && req.method === 'POST') {
      const b = await body(req);
      const entry = hub.toolHooks ? hub.toolHooks.recordEvent(b) : null;
      send(res, entry ? 200 : 400, entry ? { ok: true, event: entry } : { error: 'tool required' });
      return true;
    }
    if (p === '/api/hooks/snippet' && req.method === 'GET') {
      send(res, 200, hub.toolHooks ? { ok: true, ...hub.toolHooks.getHookSnippet() } : { ok: false });
      return true;
    }
    if (p === '/api/hooks/install-claude' && req.method === 'POST') {
      // writes the user's global ~/.claude/settings.json: only the main hub may do that (a side instance would point every
      // Claude session at its own hook script)
      if (hub.instance && !hub.instance.main) { send(res, 403, { error: 'side hub instance: install the hook from the main hub' }); return true; }
      send(res, 200, hub.toolHooks ? hub.toolHooks.installClaudeHook() : { ok: false });
      return true;
    }
    if (p === '/api/session/traces' && req.method === 'GET') {
      const sessionId = url.searchParams.get('sessionId') || '';
      const termId = url.searchParams.get('termId') || '';
      const cwd = url.searchParams.get('cwd') || '';
      send(res, 200, collectSessionTraces(hub, { sessionId, termId, cwd }));
      return true;
    }

    return false;
  }

  const workspaceSessions = createWorkspaceSessions(hub, liveSessions);
  const folderList = workspaceContexts ? createFolderListSummaries(workspaceContexts, workspaceSessions.resolveMany, logError)
    : async (entries) => entries;
  const listedFolderKey = (item) => nativeFolderKey(item.agent || 'claude', item.sessionId);
  const handle = async (p, url, req, res, body, send, authed) => {
    try { return await handleSessionRoutes(p, url, req, res, body, send, authed); }
    catch (error) {
      if (!(error instanceof WorkspaceError)) throw error;
      send(res, error.status, { ...workspaceFailure(error, req), ...(error.delivery ? { delivery: error.delivery } : {}) });
      return true;
    }
  };
  return { liveSessions, transcript, overviewStale, overviewSnapshot, handleSessionRoutes: handle, drainQueuedChat: queuedChat.tick,
    folderSession: workspaceSessions.resolve, folderSessionLinks: workspaceSessions.sessionLinks };
}

module.exports = { createSessionRoutes, autoConfirmBranchStartupPrompts };
