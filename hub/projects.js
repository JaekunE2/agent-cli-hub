const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { validate } = require('./project-validation');
const events = require('./project-events');
const handoffPhases = ['waiting', 'delivered', 'confirmed', 'received'];
const subChatReceiptAge = 30 * 24 * 60 * 60 * 1000;
const unfinishedSubChat = turn => ['accepted', 'running'].includes(turn?.state);
const retainedSubChat = turn => unfinishedSubChat(turn) || Date.now() - turn.at < subChatReceiptAge;

function recordSubChatReceipts(link, taskId, chat) {
  const byTask = link.subChatReceipts = Object.assign(Object.create(null), link.subChatReceipts);
  const records = byTask[taskId] = Object.assign(Object.create(null), byTask[taskId]);
  for (const message of chat.messages || []) {
    const turn = message.turn;
    if (message.role !== 'user' || !/^[a-f0-9]{32}$/.test(turn?.id || '')) continue;
    const at = Date.parse(turn.finishedAt || message.ts);
    if (Number.isFinite(at)) records[turn.id] = { chatId: chat.id, state: turn.state, at };
  }
  for (const [id, receipt] of Object.entries(records)) if (!retainedSubChat(receipt)) delete records[id];
}

const emptyTok = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 });
function addTok(dst, src) {
  if (!src) return dst;
  dst.input += Math.max(0, Number(src.input) || 0);
  dst.output += Math.max(0, Number(src.output) || 0);
  dst.cacheRead += Math.max(0, Number(src.cacheRead) || 0);
  dst.cacheWrite += Math.max(0, Number(src.cacheWrite) || 0);
  dst.total += Math.max(0, Number(src.total) || ((Number(src.input) || 0) + (Number(src.output) || 0) + (Number(src.cacheRead) || 0) + (Number(src.cacheWrite) || 0)));
  return dst;
}
function mergeMonotonicTok(prev, next) {
  const p = prev || emptyTok();
  const n = next || emptyTok();
  const input = Math.max(p.input || 0, Math.max(0, Number(n.input) || 0));
  const output = Math.max(p.output || 0, Math.max(0, Number(n.output) || 0));
  const cacheRead = Math.max(p.cacheRead || 0, Math.max(0, Number(n.cacheRead) || 0));
  const cacheWrite = Math.max(p.cacheWrite || 0, Math.max(0, Number(n.cacheWrite) || 0));
  const total = Math.max(p.total || 0, Number(n.total) || 0, input + output + cacheRead + cacheWrite);
  return { input, output, cacheRead, cacheWrite, total };
}

module.exports = function projects(file = path.join(__dirname, 'data', 'projects.json')) {
  let cache = null;
  const peekEntry = () => {
    let st;
    try { st = fs.statSync(file); }
    catch (e) {
      if (e.code !== 'ENOENT') throw e;
      if (cache?.missing) return cache;
      cache = { missing: true, mtimeMs: -1, size: -1, data: { projects: [], links: {}, hidden: [] }, hiddenSet: null, ownersMap: null };
      return cache;
    }
    if (cache && !cache.missing && cache.mtimeMs === st.mtimeMs && cache.size === st.size) return cache;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const data = Array.isArray(raw) ? { projects: raw, links: {}, hidden: [] } : raw;
    cache = { missing: false, mtimeMs: st.mtimeMs, size: st.size, data, hiddenSet: null, ownersMap: null };
    return cache;
  };
  const peek = () => peekEntry().data;
  const read = () => structuredClone(peek());
  const write = data => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
    try {
      const st = fs.statSync(file);
      cache = { missing: false, mtimeMs: st.mtimeMs, size: st.size, data: structuredClone(data), hiddenSet: null, ownersMap: null };
    } catch { cache = null; }
  };
  const updateLeaderTurn = (data, projectId, turn) => {
    const link = data.links[projectId] ||= { ids: [] };
    const turns = link.leaderTurns ||= [];
    const at = turns.findIndex(item => item.id === turn.id);
    if (at < 0) turns.push(turn);
    else turns[at] = turn;
  };
  const add = (list, id) => {
    if (!id || list.includes(id)) return false;
    list.push(id);
    return true;
  };
  return {
    // All fields in one board response use the same revision, including newly observed runs.
    board(pairs, liveResolver) {
      const data = read();
      this.remember(pairs, data);
      return this.list(data).map(project => {
        const { id } = project;
        const link = data.links[id];
        return { ...project, sessionIds: link?.ids || [], sessionRuns: this.sessionRuns(id, data),
          attempts: this.attempts(id, data), tokens: this.tokenSummary(id, liveResolver, data),
          subChats: link?.subChats || {}, resources: Array.isArray(link?.resources) ? link.resources : [] };
      });
    },
    list: (data = peek()) => data.projects.map((project) => ({
      ...project,
      tasks: (project.tasks || []).map((task) => {
        if (task.stage === 'review' && task.reviewPaused === undefined && ['rejected', 'error'].includes(task.reviewStatus)) {
          return { ...task, stage: 'doing', reviewPaused: true };
        }
        if (task.stage === 'review' && ['merge-pending', 'merge-integrating', 'merge-session', 'merge-blocked'].includes(task.reviewStatus)) {
          return { ...task, stage: 'merge' };
        }
        return task;
      }),
    })),
    hidden() {
      const entry = peekEntry();
      return entry.hiddenSet ||= new Set(entry.data.hidden);
    },
    records: id => peek().links[id]?.ids || [],
    attempts(id, data = peek()) {
      const hidden = data === peek() ? this.hidden() : new Set(data.hidden);
      return (data.links[id]?.attempts || []).filter(a => !a.sessionId || !hidden.has(a.sessionId));
    },
    sessionRuns(id, data = peek()) {
      const link = data.links[id];
      const hidden = data === peek() ? this.hidden() : new Set(data.hidden);
      const subChats = new Set(Object.values(link?.subChats || {}).flat().map(chat => chat.sessionId));
      return (link?.ids || []).filter(sid => link.tasks?.[sid] && !subChats.has(sid) && !hidden.has(sid)).map(sessionId => ({
        sessionId, taskId: link.tasks[sessionId], agent: link.agents?.[sessionId], account: link.accounts?.[sessionId],
      }));
    },
    sessionOwners() {
      const entry = peekEntry();
      if (entry.ownersMap) return entry.ownersMap;
      const owners = new Map();
      for (const project of entry.data.projects) {
        const link = entry.data.links[project.id];
        for (const sid of link?.ids || []) {
          if (!owners.has(sid)) owners.set(sid, { projectId: project.id, taskId: link.tasks?.[sid] });
        }
      }
      return entry.ownersMap = owners;
    },
    recordAgent: (id, sid) => peek().links[id]?.agents?.[sid],
    recordAccount: (id, sid) => peek().links[id]?.accounts?.[sid],
    recordTask: (id, sid) => peek().links[id]?.tasks?.[sid],
    allSubChats: (projectId) => peek().links[projectId]?.subChats || {},
    versionResults: (projectId, number) => peek().links[projectId]?.versionResults?.[number] || null,
    leaderTurns: projectId => peek().links[projectId]?.leaderTurns || [],
    leaderSettings: projectId => peek().links[projectId]?.leaderSettings || null,
    saveLeaderSettings(projectId, settings) {
      const data = read();
      if (!data.projects.some(project => project.id === projectId)) throw new Error('프로젝트를 찾을 수 없습니다.');
      const link = data.links[projectId] ||= { ids: [] };
      if (settings) link.leaderSettings = settings;
      else delete link.leaderSettings;
      write(data);
    },
    saveLeaderTurn(projectId, turn) {
      const data = read();
      if (!data.projects.some(project => project.id === projectId)) throw new Error('프로젝트를 찾을 수 없습니다.');
      updateLeaderTurn(data, projectId, turn);
      write(data);
    },
    improvement(projectId, id) {
      return read().links[projectId]?.improvements?.[id];
    },
    finishImprovement(projectId, id, patch) {
      const data = read();
      const receipt = data.links[projectId]?.improvements?.[id];
      if (!receipt) return null;
      Object.assign(receipt, patch);
      write(data);
      return receipt;
    },
    vaultRuns(projectId, taskId) {
      const byTask = read().links[projectId]?.vaultRuns;
      return byTask && Object.hasOwn(byTask, taskId) ? byTask[taskId] : [];
    },
    recordVaultRun(projectId, taskIds, area, agent, vault, at = Date.now()) {
      if (!vault) return;
      const data = read();
      const project = data.projects.find((p) => p.id === projectId);
      const ids = taskIds.filter((id) => project?.tasks.some((t) => t.id === id));
      if (!ids.length) return;
      const link = data.links[projectId] ||= { ids: [] };
      const byTask = link.vaultRuns = Object.assign(Object.create(null), link.vaultRuns);
      const run = { area, agent, at, applied: vault.applied, omitted: vault.omitted.map(({ id, reason }) => ({ id, reason })) };
      if (vault.error) run.error = vault.error;
      for (const id of ids) (byTask[id] ||= []).push(run);
      write(data);
    },
    listSubChats: (projectId, taskId) => read().links[projectId]?.subChats?.[taskId] || [],
    subChatReceipt(projectId, taskId, id) {
      const link = read().links[projectId];
      const receipt = link?.subChatReceipts?.[taskId]?.[id];
      if (receipt && retainedSubChat(receipt)) return receipt;
      for (const chat of link?.subChats?.[taskId] || []) {
        const message = chat.messages.find(item => item.turn?.id === id);
        if (!message) continue;
        const legacy = { chatId: chat.id, state: message.turn.state, at: Date.parse(message.turn.finishedAt || message.ts) };
        if (retainedSubChat(legacy)) return legacy;
      }
      return null;
    },
    hasUnconfirmedSubChat(projectId, taskId) {
      const link = read().links[projectId];
      return Object.values(link?.subChatReceipts?.[taskId] || {}).some(unfinishedSubChat)
        || (link?.subChats?.[taskId] || []).some(chat => chat.messages.some(message => unfinishedSubChat(message.turn)));
    },
    saveSubChat(projectId, taskId, chat) {
      if (!projectId || !taskId || !chat?.id) return null;
      const data = read();
      const link = data.links[projectId] ||= { ids: [] };
      const byTask = (link.subChats ||= {});
      const list = (byTask[taskId] ||= []);
      const idx = list.findIndex((c) => c.id === chat.id);
      recordSubChatReceipts(link, taskId, chat);
      const next = {
        id: String(chat.id),
        title: String(chat.title || '서브 개발 채팅').slice(0, 120),
        agent: String(chat.agent || 'codex'),
        account: String(chat.account || ''),
        model: String(chat.model || ''),
        effort: String(chat.effort || ''),
        ...(chat.cwd ? { cwd: String(chat.cwd) } : {}),
        ...(chat.isolation && { isolation: chat.isolation }),
        sessionId: chat.sessionId ? String(chat.sessionId) : '',
        createdAt: chat.createdAt || Date.now(),
        updatedAt: Date.now(),
        messages: Array.isArray(chat.messages) ? chat.messages.slice(-120).map((m) => ({
          role: m.role === 'user' ? 'user' : 'assistant',
          text: String(m.text || '').slice(0, 12000),
          ts: m.ts || new Date().toISOString(),
          ...(typeof m.error === 'string' && m.error ? { error: m.error.slice(0, 1000) } : {}),
          ...(m.role === 'user' && /^[a-f0-9]{32}$/.test(m.turn?.id || '') && {
            turn: { id: m.turn.id, state: m.turn.state, finishedAt: m.turn.finishedAt || '' },
          }),
        })) : [],
      };
      if (idx >= 0) list[idx] = next;
      else list.push(next);
      write(data);
      return next;
    },
    deleteSubChat(projectId, taskId, chatId) {
      const data = read();
      const list = data.links[projectId]?.subChats?.[taskId];
      if (!Array.isArray(list)) return false;
      const next = list.filter((c) => c.id !== chatId);
      if (next.length === list.length) return false;
      recordSubChatReceipts(data.links[projectId], taskId, list.find(chat => chat.id === chatId));
      data.links[projectId].subChats[taskId] = next;
      write(data);
      return true;
    },
    closeSubChatWorkspace(projectId, taskId, isolation) {
      const data = read();
      const chats = data.links[projectId]?.subChats?.[taskId] || [];
      for (const chat of chats) {
        if (chat.isolation?.workspace === isolation.workspace) chat.isolation = isolation;
      }
      write(data);
      return chats;
    },
    getResources: (projectId) => {
      const list = read().links[projectId]?.resources;
      return Array.isArray(list) ? list : [];
    },
    saveResources(projectId, resources) {
      if (!projectId) return [];
      const data = read();
      const link = data.links[projectId] ||= { ids: [] };
      const clean = (Array.isArray(resources) ? resources : [])
        .map((r, i) => ({
          id: String(r?.id || `res-${Date.now().toString(36)}-${i}`).slice(0, 40),
          hostId: String(r?.hostId || 'local').trim().slice(0, 40) || 'local',
          role: ['dataset', 'workspace', 'model', 'server', 'program', 'other'].includes(r?.role) ? r.role : 'dataset',
          path: String(r?.path || '').trim().slice(0, 260),
          note: String(r?.note || '').trim().slice(0, 140),
        }))
        .filter((r) => r.path || r.note || r.hostId !== 'local')
        .slice(0, 30);
      link.resources = clean;
      write(data);
      return clean;
    },
    hide(id) {
      const data = read();
      if (add(data.hidden, id)) write(data);
    },
    // Persistent multi-CLI session & token ledger: switching a task's CLI NEVER discards prior CLI tokens.
    remember(pairs, data) {
      if (!pairs.length) return;
      data ||= read();
      let changed = false;
      for (const { projectId, sessionId, taskId, version, agent, accountId, tokens, attempt } of pairs) {
        if (!sessionId && !attempt) continue;
        if (!Object.hasOwn(data.links, projectId) && !data.projects.some(p => p.id === projectId)) continue;
        const link = data.links[projectId] ||= { ids: [] };
        if (attempt && taskId && attempt.startedAt) {
          const list = link.attempts ||= [];
          const at = list.findIndex(a => attempt.apiAttemptId
            ? a.apiAttemptId===attempt.apiAttemptId && a.taskId===taskId
            : !a.apiAttemptId && a.termId === attempt.termId && a.startedAt === attempt.startedAt);
          const row = { ...list[at], taskId, agent, ...attempt, ...(sessionId && { sessionId }) };
          if (at < 0 || JSON.stringify(list[at]) !== JSON.stringify(row)) {
            if (at < 0) list.push(row);
            else list[at] = row;
            changed = true;
          }
        }
        if (!sessionId) continue;
        changed = add(link.ids, sessionId) || changed;
        if (agent && link.agents?.[sessionId] !== agent) {
          (link.agents ||= {})[sessionId] = agent;
          changed = true;
        }
        if (accountId && link.accounts?.[sessionId] !== accountId) {
          (link.accounts ||= {})[sessionId] = accountId;
          changed = true;
        }
        if (taskId && link.tasks?.[sessionId] !== taskId) {
          (link.tasks ||= {})[sessionId] = taskId;
          changed = true;
        }
        const taskVersion = taskId ? data.projects.find((p) => p.id === projectId)?.tasks.find((task) => task.id === taskId)?.version : undefined;
        const sessionVersion = taskVersion ?? version;
        if (sessionVersion !== undefined && link.versions?.[sessionId] !== sessionVersion) {
          (link.versions ||= {})[sessionId] = sessionVersion;
          changed = true;
        }
        if (tokens && typeof tokens === 'object') {
          const ledger = (link.tokenLedger ||= {});
          const prev = ledger[sessionId];
          const merged = mergeMonotonicTok(prev, tokens);
          const nextEntry = {
            taskId: taskId || prev?.taskId || link.tasks?.[sessionId] || null,
            agent: agent || prev?.agent || link.agents?.[sessionId] || 'unknown',
            accountId: accountId || prev?.accountId || link.accounts?.[sessionId] || null,
            ...merged,
            ...(!merged.total && (tokens.reported || prev?.reported) ? { reported: true } : {}),
            updatedAt: Date.now(),
          };
          if (!prev
            || prev.reported !== nextEntry.reported || prev.input !== nextEntry.input || prev.output !== nextEntry.output
            || prev.cacheRead !== nextEntry.cacheRead || prev.cacheWrite !== nextEntry.cacheWrite
            || prev.total !== nextEntry.total || prev.taskId !== nextEntry.taskId || prev.agent !== nextEntry.agent) {
            ledger[sessionId] = nextEntry;
            changed = true;
          }
        }
        if (link.deleted) changed = add(data.hidden, sessionId) || changed;
      }
      if (changed) write(data);
    },
    // Aggregate cumulative tokens across ALL CLIs (Claude / Codex / AGY / Cursor) ever used for a Project & each Task.
    // Also computes `rollupByTask`, which rolls every descendant subtask's tokens up to its ancestor/top-level tasks!
    tokenSummary(projectId, liveResolver = null, data = read()) {
      const link = data.links[projectId];
      const project = data.projects.find((p) => p.id === projectId);
      const total = emptyTok();
      const byAgent = {};
      const byTask = {};
      const byVersion = {};
      const rollupByTask = {};
      if (!link) return { total, byAgent, byTask, byVersion, rollupByTask, sessions: 0, unmeasured: 0 };
      const tasks = project?.tasks || [];
      const versionsByTask = new Map(tasks.map((task) => [task.id, task.version || '']));
      const allSids = new Set([...(link.ids || []), ...Object.keys(link.tokenLedger || {})]);
      let counted = 0;
      for (const sid of allSids) {
        const stored = link.tokenLedger?.[sid];
        const live = typeof liveResolver === 'function' ? liveResolver(sid) : null;
        const tok = mergeMonotonicTok(stored, live);
        const tid = stored?.taskId || link.tasks?.[sid] || null;
        const version = versionsByTask.get(tid) ?? link.versions?.[sid];
        const entry = version === undefined ? null : (byVersion[version] ||= { total: emptyTok(), byAgent: {}, sessions: 0, unmeasured: 0 });
        if (!tok.total && !stored?.reported && !live?.reported) {
          if (entry) entry.unmeasured++;
          continue;
        }
        counted++;
        const ag = stored?.agent || link.agents?.[sid] || 'unknown';
        addTok(total, tok);
        addTok(byAgent[ag] ||= emptyTok(), tok);
        if (entry) {
          addTok(entry.total, tok);
          addTok(entry.byAgent[ag] ||= emptyTok(), tok);
          entry.sessions++;
        }
        if (tid) {
          const tEntry = (byTask[tid] ||= { total: emptyTok(), byAgent: {}, sessions: 0 });
          addTok(tEntry.total, tok);
          addTok(tEntry.byAgent[ag] ||= emptyTok(), tok);
          tEntry.sessions++;
        }
      }

      // Build hierarchical rollup so any parent/top-level task includes its own tokens + all descendant subtasks' tokens
      const childrenByParent = new Map();
      const taskIdSet = new Set(tasks.map((t) => t.id));
      for (const t of tasks) {
        if (t.parentId && t.parentId !== t.id && versionsByTask.get(t.parentId) === versionsByTask.get(t.id)) {
          (childrenByParent.get(t.parentId) || childrenByParent.set(t.parentId, []).get(t.parentId)).push(t.id);
        }
      }
      const allTaskIds = new Set([...taskIdSet, ...Object.keys(byTask)]);
      for (const rootId of allTaskIds) {
        const own = byTask[rootId];
        const rTotal = emptyTok();
        const oTotal = emptyTok();
        const sTotal = emptyTok();
        const rByAgent = {};
        let rSessions = 0;
        let subSessions = 0;
        if (own) {
          addTok(rTotal, own.total);
          addTok(oTotal, own.total);
          rSessions += own.sessions || 0;
          for (const [ag, v] of Object.entries(own.byAgent || {})) addTok(rByAgent[ag] ||= emptyTok(), v);
        }
        // Traverse all descendant subtasks (BFS with cycle guard)
        const queue = [...(childrenByParent.get(rootId) || [])];
        const visited = new Set([rootId]);
        while (queue.length) {
          const cid = queue.shift();
          if (visited.has(cid)) continue;
          visited.add(cid);
          const cData = byTask[cid];
          if (cData) {
            addTok(rTotal, cData.total);
            addTok(sTotal, cData.total);
            rSessions += cData.sessions || 0;
            subSessions += cData.sessions || 0;
            for (const [ag, v] of Object.entries(cData.byAgent || {})) addTok(rByAgent[ag] ||= emptyTok(), v);
          }
          for (const nxt of (childrenByParent.get(cid) || [])) {
            if (!visited.has(nxt)) queue.push(nxt);
          }
        }
        rollupByTask[rootId] = {
          total: rTotal,
          ownTotal: oTotal,
          subTotal: sTotal,
          byAgent: rByAgent,
          sessions: rSessions,
          subSessions,
          subtaskCount: visited.size - 1,
        };
      }

      return { total, byAgent, byTask, byVersion, rollupByTask, sessions: counted, unmeasured: allSids.size - counted };
    },
    remove(id, revision) {
      const data = read();
      const project = data.projects.find(p => p.id === id);
      if (!project) throw new Error('Project를 찾을 수 없습니다.');
      if (project.revision !== revision) throw new Error('다른 화면에서 변경했습니다. 새로고침 후 다시 삭제하세요.');
      const link = data.links[id] ||= { ids: [] };
      link.deleted = true;
      delete link.vaultRuns;
      for (const sid of link.ids) add(data.hidden, sid);
      data.projects = data.projects.filter(p => p.id !== id);
      write(data);
      return link.ids.length;
    },
    markExecution({ projectId, taskId }, runId, phase, at) {
      const data = read();
      const project = data.projects.find(p => p.id === projectId);
      const task = project?.tasks.find(t => t.id === taskId);
      if (task?.stage !== 'doing' || task.reviewPaused || !runId
        || (task.lastRun?.apiAttemptId || task.lastRun?.termId) !== runId
        || !['delivered', 'writing', 'received', 'reply-queued', 'awaiting-input'].includes(phase)
        || (['reply-queued', 'awaiting-input'].includes(phase) && task.reviewStatus !== 'awaiting-input')
        || !events.append(task, phase, at)) return false;
      project.updatedAt = Date.now();
      project.revision++;
      write(data);
      return true;
    },
    advanceHandoff({ projectId, taskId }, termId, dispatchAt, phase) {
      const data = read();
      const project = data.projects.find((p) => p.id === projectId);
      const task = project?.tasks.find((t) => t.id === taskId);
      const handoff = task?.handoff;
      const next = handoffPhases.indexOf(phase);
      if (!(project?.autopilot || task?.leaderTurnId) || !handoff || task.stage !== 'doing' || task.autoExclude || task.reviewPaused
        || task.lastRun?.termId !== termId || next < 1 || handoff.history.length !== next) return false;
      if (next === 1) {
        const done = new Set(project.tasks.filter((t) => t.stage === 'done').map((t) => t.id));
        if (handoff.termId || dispatchAt < handoff.history[0].at || !(task.prerequisites || task.after).every((id) => done.has(id))) return false;
      } else if (handoff.termId !== termId || handoff.history[1].at !== dispatchAt) return false;
      handoff.termId = termId;
      handoff.history.push({ phase, at: next === 1 ? dispatchAt : Date.now() });
      events.append(task, phase === 'confirmed' ? 'writing' : phase, handoff.history.at(-1).at);
      project.revision++;
      project.updatedAt = Date.now();
      write(data);
      return true;
    },
    save(input, { taskRun, taskLaunchBlock, reviewRun, mergeRun, fileRun, improvement, versionResults, leaderTurn, dispatch, preview, earlyReview, nativeActivity, scopeAlert } = {}) {
      const clean = validate(input), data = read(), all = data.projects;
      const old = input.id && all.find(p => p.id === input.id);
      if (input.id && !old) throw new Error('프로젝트를 찾을 수 없습니다.');
      if (old && input.revision !== old.revision) throw new Error('다른 화면에서 변경했습니다. 새로고침 후 다시 저장하세요.');
      const project = { ...clean, id: old?.id || randomUUID(), revision: (old?.revision || 0) + 1, updatedAt: Date.now() };
      const vaultRuns = data.links[project.id]?.vaultRuns;
      if (vaultRuns) {
        const taskIds = new Set(project.tasks.map((task) => task.id));
        for (const id of Object.keys(vaultRuns)) if (!taskIds.has(id)) delete vaultRuns[id];
      }
      if (old && !old.agent && !input.agent) delete project.agent;
      if (old?.mcpFallbackAgent && !Object.hasOwn(input, 'mcpFallbackAgent')) project.mcpFallbackAgent = old.mcpFallbackAgent;
      if (old?.reviewSettings && !Object.hasOwn(input, 'reviewSettings')) project.reviewSettings = old.reviewSettings;
      if (old?.execution && !Object.hasOwn(input, 'execution')) project.execution = old.execution;
      if (old?.tasks.some(t => ['merge-integrating', 'merge-session'].includes(t.reviewStatus) && !t.reviewPaused)
        && JSON.stringify(old.execution?.merge) !== JSON.stringify(project.execution?.merge)) {
        throw new Error('진행 중인 통합이 끝난 후 충돌 해결 실행기를 변경하세요.');
      }
      if (old?.maxConcurrent && input.maxConcurrent === undefined) project.maxConcurrent = old.maxConcurrent;
      if (old?.earlyChecks && input.earlyChecks === undefined) project.earlyChecks = true;
      const priorTasks = new Map(old?.tasks?.map((task) => [task.id, task]));
      const inputs = new Map(input.tasks.map(task => [task.id, task]));
      const delegated = new Set(leaderTurn?.taskIds || []);
      const fileRuns = new Map(old?.fileRuns?.map((run) => [run.id, run]));
      if (fileRun) fileRuns.set(fileRun.id, fileRun);
      for (const task of project.tasks) {
        const prior = priorTasks.get(task.id);
        if (!prior && project.execution?.card && task.stage === 'planned' && !task.agent && !task.account && !task.model
          && inputs.get(task.id).apiExecution === undefined) {
          Object.assign(task, require('./project-execution-settings').assign(project.execution.card));
        }
        const samePaths = JSON.stringify(prior?.writePaths) === JSON.stringify(task.writePaths);
        if (prior && !samePaths && prior.stage !== 'planned' && !prior.reviewPaused) {
          throw new Error('작업이 진행 중일 때는 담당 경로를 변경할 수 없습니다.');
        }
        const newStart = dispatch?.starts.get(task.id);
        const base = newStart?.startBase || prior?.startBase;
        if (task.stage !== 'planned' && base) task.startBase = base;
        const forecast = preview?.get(task.id) || prior?.mergePreview;
        if (forecast && ['merge', 'review', 'done'].includes(task.stage)) task.mergePreview = forecast;
        const waiting = dispatch?.waits.get(task.id) || (samePaths && prior?.dispatchWait);
        if (task.stage === 'planned' && waiting && !task.autoExclude) task.dispatchWait = waiting;
        const sameChecks = samePaths && JSON.stringify(prior?.checks) === JSON.stringify(task.checks);
        const reviewExecution = task.id === reviewRun?.taskId ? reviewRun.run?.target : prior?.reviewExecution;
        if (reviewExecution) task.reviewExecution = reviewExecution;
        if (prior?.leaderTurnId || delegated.has(task.id)) task.leaderTurnId = prior?.leaderTurnId || leaderTurn.id;
        if (task.stage === 'review' && ['reviewing', 'error'].includes(task.reviewStatus)) {
          const run = task.id === reviewRun?.taskId ? reviewRun.run : prior?.reviewRun;
          if (run) task.reviewRun = run;
        }
        if (((task.stage === 'merge' || task.stage === 'review') && task.reviewStatus.startsWith('merge-')) || (task.stage === 'done' && task.reviewStatus === 'approved')) {
          const run = task.id === mergeRun?.taskId ? mergeRun.run : prior?.mergeRun;
          if (run) task.mergeRun = run;
        }
        const newRun = task.id === taskRun?.taskId;
        const warning = scopeAlert?.taskId === task.id ? scopeAlert.value : prior?.scopeAlert;
        if (warning && !newRun && samePaths && task.stage === 'doing' && prior?.worktreePath === task.worktreePath) {
          task.scopeAlert = warning;
        }
        if (task.checks && sameChecks && prior?.title === task.title && prior.detail === task.detail
          && !['planned', 'done'].includes(task.stage)) {
          const finished = prior.reviewRun?.verification?.items;
          const evidence = !task.reviewRun && finished ? finished.filter(row =>
            (row.reusable || row.reused) && row.verdict === 'APPROVE' && row.fingerprint)
            .map(({ id, fingerprint, reason }) => ({ id, fingerprint, reason })) : prior.checkProof;
          if (evidence?.length) task.checkProof = evidence;
          if (project.earlyChecks && !newRun && ['doing', 'review'].includes(task.stage)) {
            const batches = earlyReview?.taskId === task.id ? earlyReview.batches : prior.earlyReview;
            if (batches?.length) task.earlyReview = batches;
          }
        }
        if (task.checks && sameChecks && !task.reviewRun && !newRun && task.stage !== 'planned'
          && prior?.title === task.title && prior.detail === task.detail) {
          const proof = prior.reviewRun?.verification?.items || prior.checkResults;
          if (proof) task.checkResults = proof.map(({ verdict, reason, reused, startedAt, finishedAt }) => ({
            verdict, reason, ...(reused && { reused }), ...(startedAt && { startedAt, finishedAt }),
          }));
        }
        const lastRun = newRun ? taskRun.run : prior?.lastRun;
        if (lastRun) task.lastRun = lastRun;
        const native = task.id === nativeActivity?.taskId ? nativeActivity.data : prior?.nativeActivity;
        if (!newRun && native && task.stage !== 'planned') task.nativeActivity = native;
        const capture = fileRuns.get(lastRun?.fileRunId);
        if (capture && !capture.finishedAt && (capture.completingAt || task.stage === 'done')) {
          const completion = capture.completingAt ? capture : { ...capture, completingAt: Date.now(),
            reviewStatus: task.reviewStatus === 'reviewing' ? '' : task.reviewStatus,
            reviewNote: task.reviewStatus === 'reviewing' ? '' : task.reviewNote };
          if (completion !== capture) fileRuns.set(capture.id, completion);
          Object.assign(task, { stage: 'review', reviewStatus: completion.reviewStatus, reviewNote: completion.reviewNote });
        }
        if (task.stage === 'planned' || (task.stage === 'doing' && prior?.stage === 'planned' && !newRun)) {
          if ((project.autopilot || task.leaderTurnId) && !task.autoExclude && (task.prerequisites || task.after).length) {
            task.handoff = prior?.stage === 'planned' && prior.handoff
              ? prior.handoff : { history: [{ phase: 'waiting', at: Date.now() }] };
          }
        } else if (prior?.handoff && (!newRun || taskRun.trackHandoff || prior.handoff.termId)) {
          task.handoff = prior.handoff;
        }
        if (task.id === taskLaunchBlock?.taskId) task.launchBlock = taskLaunchBlock.block;
        else if (!newRun && prior?.launchBlock) task.launchBlock = prior.launchBlock;
        require('./project-test-times').record(task, prior, newRun, reviewRun, mergeRun);
        events.record(task, project, prior, newRun);
      }
      require('./project-review-inputs').assertUnchanged(priorTasks, project.tasks);
      if (fileRuns.size) project.fileRuns = [...fileRuns.values()];
      if (improvement) {
        const link = data.links[project.id] ||= { ids: [] };
        (link.improvements ||= {})[improvement.id] = improvement;
      }
      if (versionResults) {
        const link = data.links[project.id] ||= { ids: [] };
        const results = link.versionResults ||= {};
        results[versionResults.number] ||= versionResults;
      }
      if (leaderTurn) updateLeaderTurn(data, project.id, leaderTurn);
      if (old) all[all.indexOf(old)] = project; else all.push(project);
      write(data);
      return project;
    },
  };
};
