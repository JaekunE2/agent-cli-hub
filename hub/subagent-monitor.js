'use strict';

const fs = require('node:fs');
const path = require('node:path');
const fingerprint = text => require('node:crypto').createHash('sha256').update(text).digest('base64url');
const { existing, transcriptFile, readEvents, safeId, safeTermId, parentSession } = require('./subagent-files');
const { applyEvent, finish } = require('./subagent-state');
const { outputText } = require('./subagent-events');
const { readAgySubagents } = require('./agy-subagents');
const { agyBackgroundTasks } = require('./agy-background-tasks');

const monitors = new WeakMap();
const getTerm = (hub, id) => safeTermId(id) && hub.terms.get(String(id));
function scopeFor(hub, { termId, sessionId, agent } = {}) {
  if (sessionId?.startsWith('term:')) {
    const id = sessionId.slice(5);
    if (termId && termId !== id) return null;
    termId = id;
    sessionId = '';
  }
  let term = getTerm(hub, termId);
  if (termId && !term) return null;
  if (!term && sessionId) term = [...hub.terms.values()].find(t => parentSession(hub, t) === sessionId);
  const linked = parentSession(hub, term);
  if (term && sessionId && linked !== sessionId) return null;
  const sid = linked || sessionId;
  if (!term && (!safeId(sid) || !transcriptFile(hub, sid))) return null;
  let scopes = monitors.get(hub);
  if (!scopes) monitors.set(hub, scopes = new Map());
  const key = term ? `term:${term.id}` : sid;
  let state = scopes.get(key);
  const startedAt = term?.startedAt || term?.meta?.spawnedAt;
  if (!state || (state.sessionId && state.sessionId !== sid)
      || (state.term && (state.startedAt !== startedAt || (!startedAt && state.term !== term)))) {
    if (scopes.size >= 256 && !scopes.has(key)) scopes.delete(scopes.keys().next().value);
    state = (term && sid && scopes.get(sid)) || { calls: new Map(), pending: new Map(), cursor: {}, children: new Map(), hooks: new Set(), workers: new Map() };
    scopes.set(key, state);
    if (term && sid) scopes.delete(sid);
  }
  const keepFile = state.file && state.sessionId === sid && fs.existsSync(state.file);
  const file = keepFile ? state.file : transcriptFile(hub, sid, term);
  if (file !== state.file) state.cursor = {};
  Object.assign(state, { sessionId: sid, file, term, startedAt, agent: (term && hub.agentOf?.(term)) || hub.index?.get(sid)?.agent || agent || 'claude' });
  return state;
}

function claudeLogs(state) {
  if (!state.file || state.agent !== 'claude') return;
  const dir = path.join(path.dirname(state.file), path.basename(state.file, '.jsonl'), 'subagents');
  const unmatched = new Map(), known = new Set();
  for (const call of state.calls.values()) {
    if (call.childId) known.add(call.childId);
    else if (call.prompt) {
      const key = fingerprint(call.prompt);
      if (!unmatched.has(key)) unmatched.set(key, []);
      unmatched.get(key).push(call);
    }
  }
  // Match only unique prompts. Keep bounded fingerprints, never the other children's messages.
  const candidates = new Map(), heads = new Map();
  if (unmatched.size && fs.existsSync(dir)) for (const name of fs.readdirSync(dir)) {
    const id = /^agent-([\w-]+)\.jsonl$/.exec(name)?.[1];
    if (!id || known.has(id)) continue;
    const file = path.join(dir, name);
    const head = {...state.heads?.get(file)};
    let first;
    const changed = readEvents(file, head, e => { if (e.type === 'user') first ??= e; }, 256_000, true, {verifyPath:true});
    if (changed == null) continue;
    if (changed) {
      head.prompt = typeof first?.text === 'string' && fingerprint(first.text);
      head.ts = first?.ts;
    }
    if (heads.size < 256) heads.set(file, head);
    const matches = (unmatched.get(head.prompt) || []).filter(call => !head.ts || head.ts >= call.startedAt - 2000);
    if (matches.length === 1) {
      const call = matches[0];
      candidates.set(call, candidates.has(call) ? null : id);
    }
  }
  state.heads = heads;
  for (const [call, id] of candidates) if (id) call.childId = id;
  for (const call of state.calls.values()) {
    if (safeId(call.childId)) call.logPath = existing(path.join(dir, `agent-${call.childId}.jsonl`));
  }
}

function sync(hub, state) {
  const { term, agent, calls } = state;
  for (const hook of hub.toolHooks?.getSubagentEvents?.({ termId: term?.id, sessionId: state.sessionId }) || []) {
    if (state.sessionId && hook.sessionId && state.sessionId !== hook.sessionId) continue;
    if (!hook.sessionId && term?.startedAt && hook.ts < term.startedAt) continue;
    const id = `${hook.callId}:${hook.status}:${hook.ts}`;
    if (state.hooks.has(id)) continue;
    state.hooks.add(id);
    if (state.hooks.size > 600) state.hooks.delete(state.hooks.values().next().value);
    applyEvent(state, {
      type: hook.status === 'start' ? 'call' : 'result', id: hook.callId, tool: hook.tool,
      input: hook.input, output: hook.output, subagentId: hook.subagentId, ts: hook.ts, failed: hook.status === 'error',
    }, agent);
  }
  readEvents(state.file, state.cursor, e => {
    applyEvent(state, e, agent);
    if ((e.type === 'terminal-status' || e.type === 'turn-aborted') && e.ts) {
      state.parentEnd = e.ts;
      for (const call of calls.values()) stopOrphan(call, e.ts);
    }
    const taskId = /<task-id>([\w-]+)<\/task-id>/.exec(e.text || '')?.[1];
    const status = /<status>(completed|failed|stopped|killed)<\/status>/.exec(e.text || '')?.[1];
    if (agent === 'claude' && e.type === 'user' && taskId && status) {
      for (const call of calls.values()) if (call.childId === taskId) {
        finish(call, status === 'completed' ? 'done' : 'stopped', e.ts, /<summary>([\s\S]*?)<\/summary>/.exec(e.text)?.[1]);
      }
    }
  }, 2_000_000, false, { fastScan: true });
  const native = agent === 'agy' && readAgySubagents(state.sessionId, hub.index?.agyRoot);
  const nativeChildren = new Map((native?.children || []).map(child => [child.id, child]));
  for (const child of nativeChildren.values()) {
    const id = `agy-child:${child.id}`;
    const matched = [...calls.values()].find(call => call.id !== id && call.childSessionId === child.id);
    if (matched) {
      calls.delete(id);
      if (child.status === 'stopped' || child.status === 'done' && matched.status === 'running') {
        finish(matched, child.status, child.at);
      }
      if (child.status === 'running' && child.at >= (matched.finishedAt || 0) && !matched.stoppedAt) {
        Object.assign(matched, { status: 'running', finishedAt: null });
      }
      continue;
    }
    const call = calls.get(id) || { id, agent, tool: 'invoke_subagent', name: child.name,
      childSessionId: child.id, status: 'running', async: true, startedAt: child.at || Date.now(), finishedAt: null };
    if (child.status === 'running') Object.assign(call, { status: 'running', finishedAt: null, stoppedAt: null });
    else if (child.status && call.status !== child.status) finish(call, child.status, child.at);
    calls.set(id, call);
  }
  claudeLogs(state);
  const now = Date.now();
  let parentLogMtime = 0;
  if (state.file) {
    try { parentLogMtime = fs.statSync(state.file).mtimeMs; } catch {}
  }
  const status = term && (term.exited != null ? 'exited' : term.status || hub[`${agent}Status`]?.(term));
  if (status === 'idle' && state.parentStatus === 'busy') state.idleAt = now;
  state.parentStatus = status;
  const stoppedAt = Math.max(state.idleAt || 0, state.parentEnd || 0, term?._subagentsInterruptedAt || 0,
    status === 'exited' ? term.exitedAt || now : 0);
  let targets;
  for (const call of calls.values()) {
    if (call.childSessionId) {
      // Resolve terminal identities once per poll. A later poll may see a resumed session.
      if (!targets) {
        targets = new Map();
        for (const t of hub.terms.values()) {
          if (t === term) continue;
          const sid = parentSession(hub, t);
          if (sid && !targets.has(sid)) targets.set(sid, t);
        }
      }
      const target = targets.get(call.childSessionId);
      call.targetTermId = target ? String(target.id) : undefined;
      const indexedChild = hub.index?.get(call.childSessionId);
      const needLogLookup = !call.logPath && (indexedChild?.file || !call._logCheckAt || (call.status === 'running' ? now - call._logCheckAt > 4000 : now - call._logCheckAt > 30_000));
      if (needLogLookup) {
        call._logCheckAt = now;
        call.logPath = transcriptFile(hub, call.childSessionId, term);
      }
      call.targetSessionId = (hub.index?.get(call.childSessionId) || call.logPath) && !hub.projects?.hidden?.().has(call.childSessionId)
        ? call.childSessionId : undefined;
      let child = state.children.get(call.childSessionId);
      if (!child) state.children.set(call.childSessionId, child = { cursor: {} });
      readEvents(call.logPath, child.cursor, e => {
        if (e.type === 'assistant' && e.text) child.lastMessage = e.text;
        // Codex forks can copy an aborted parent turn into a still-running child log.
        if (e.type === 'terminal-status' || (agent === 'agy' && e.type === 'child-turn-complete')) child.end = e;
      });
      if (nativeChildren.get(call.childSessionId)?.status !== 'running' && child.end &&
          child.end.ts >= (call.resumedAt || call.startedAt) && (call.status === 'running' || call.stoppedAt)) {
        finish(call, child.end.status, child.end.ts, child.lastMessage);
      }
    }
    const interruptedOrExited = (term?._subagentsInterruptedAt && term._subagentsInterruptedAt >= (call.resumedAt || call.startedAt))
      || status === 'exited' || (state.parentEnd && state.parentEnd >= (call.resumedAt || call.startedAt));
    const childTermAlive = !interruptedOrExited && call.targetTermId && hub.terms.get(String(call.targetTermId))?.exited === null;
    let childLogMtime = 0;
    let childLogActive = false;
    if (!interruptedOrExited && call.logPath && call.status === 'running') {
      try {
        childLogMtime = fs.statSync(call.logPath).mtimeMs;
        if (now - childLogMtime < 90_000 || (state.idleAt && childLogMtime > state.idleAt)) childLogActive = true;
      } catch {}
    }
    const latestActivityMtime = Math.max(parentLogMtime, childLogMtime);
    const asyncAlive = !interruptedOrExited && !!call.async && call.status === 'running'
      && (nativeChildren.get(call.childSessionId)?.status === 'running' ||
        status === 'busy' || !latestActivityMtime || (now - latestActivityMtime < 5 * 60_000));
    const parentIdleOrDetached = !term || status === 'idle' || status === 'exited';
    const staleAfterIdle = parentIdleOrDetached && latestActivityMtime > 0 && (now - latestActivityMtime >= 5 * 60_000);
    const effectiveCutoff = stoppedAt || (staleAfterIdle ? now : 0);
    if (call.status === 'running' && effectiveCutoff && !childTermAlive && !childLogActive && !asyncAlive) {
      const msg = call.lastMessage || state.children.get(call.childSessionId)?.lastMessage || '';
      if (msg) finish(call, 'done', effectiveCutoff, msg);
      else stopOrphan(call, effectiveCutoff);
    }
  }
  if (calls.size > 200) for (const [id, call] of calls) {
    if (call.status !== 'running') calls.delete(id);
    if (calls.size <= 200) break;
  }
}

function stopOrphan(call, cutoff) {
  if ((call.resumedAt || call.startedAt) > cutoff || call.stoppedAt) return;
  if (call.status !== 'running' && call.finishedAt <= cutoff) return;
  finish(call, 'stopped', cutoff);
  call.stoppedAt = cutoff;
}

function listCalls(hub, params) {
  const state = scopeFor(hub, params);
  if (!state) return [];
  sync(hub, state);
  const items = [...state.calls.values()];
  const parent = state.term;
  if (state.agent === 'agy') {
    const parentSpawnedAt = parent ? (parent.meta?.spawnedAt || parent.startedAt || 0) : 0;
    for (const task of agyBackgroundTasks(state.file, state.sessionId)) {
      const stale = task.status === 'running' && (
        (parent && parent.exited != null) ||
        (parentSpawnedAt && task.startedAt && task.startedAt < parentSpawnedAt)
      );
      items.push(stale
        ? { ...task, status: 'stopped', finishedAt: (parent && parent.exited != null ? parent.exitedAt : parentSpawnedAt) || Date.now() }
        : task);
    }
  }
  const task = parent?.meta?.projectTask;
  const project = task && hub.projects?.list?.().find(item => item.id === task.projectId);
  const parentTask = project?.tasks.find(item => item.id === task.taskId);
  if (parent) for (const child of hub.terms.values()) {
    if (child === parent || child.meta?.windowParent) continue;
    const childLink = child.meta?.parentTermId ?? child.meta?.projectTask?.parentTermId;
    if (childLink != null) {
      if (String(childLink) !== String(parent.id)) continue;
    } else {
      const childTask = child.meta?.projectTask;
      const childMeta = childTask?.projectId === project?.id && project?.tasks.find(item => item.id === childTask?.taskId);
      if (!parentTask || !childMeta || childMeta.parentId !== parentTask.id || childMeta.version !== parentTask.version) continue;
      const matches = [...hub.terms.values()].filter(t => t.meta?.projectTask?.projectId === project.id && t.meta.projectTask.taskId === parentTask.id);
      if (matches.length !== 1) continue;
    }
    if (items.some(item => item.targetTermId === String(child.id))) continue;
    const startedAt = child.startedAt || child.meta?.spawnedAt || 0;
    const cutoff = Math.max(state.idleAt || 0, parent._subagentsInterruptedAt || 0, parent.exited != null ? parent.exitedAt || Date.now() : 0);
    if (cutoff && startedAt <= cutoff && !state.workers.has(child.id)) state.workers.set(child.id, cutoff);
    const stopped = state.workers.get(child.id);
    items.push({
      id: `term:${child.id}`, agent: hub.agentOf?.(child) || 'cursor', tool: 'Hub',
      name: child.meta?.customTitle || child.title, description: '', targetTermId: String(child.id),
      status: child.exited === 0 && (!stopped || child.exitedAt && child.exitedAt <= stopped) ? 'done' : stopped || child.exited != null ? 'stopped' : 'running',
      startedAt, finishedAt: stopped || child.exitedAt || null,
    });
  }
  return items.sort((a, b) => b.startedAt - a.startedAt);
}

// Overview is on the interactive path. Refresh one terminal per turn, never a full log scan per request.
function createSubagentSummary(hub, read = listSubagents) {
  const cache = new WeakMap(), pending = new Set();
  function refresh() {
    const term = pending.values().next().value;
    pending.delete(term);
    const item = cache.get(term);
    if (term.exited === null && hub.terms.get(String(term.id)) === term) {
      try {
        const list = read(hub, { termId: String(term.id) });
        const running = list.filter(call => call.status === 'running').length;
        item.summary = list.length ? { running, total: list.length } : null;
      } catch {} // Keep the last result if a log is rotating.
      item.at = Date.now();
    }
    if (pending.size) setTimeout(refresh, 25).unref();
  }
  return (term, busy) => {
    if (!term || term.exited !== null) return;
    let item = cache.get(term);
    if (!item) cache.set(term, item = {});
    const active = busy || item.summary?.running || term.lastOutputAt > item.at || term.lastInputAt > item.at;
    if (!item.at || Date.now() - item.at >= (active ? 3000 : 60000)) {
      if (!pending.size) setImmediate(refresh).unref();
      pending.add(term);
    }
    return item.summary;
  };
}

function listSubagents(hub, params) {
  return listCalls(hub, params).map(({ id, agent, tool, name, description, status, startedAt, finishedAt, targetSessionId, targetTermId, logPath, daemon }) =>
    ({ id, agent, tool, name, description, status, startedAt, finishedAt, targetSessionId, targetTermId, logPath,
      ...(targetTermId && { targetStartedAt:hub.terms.get(targetTermId)?.startedAt }),
      ...(daemon ? { daemon: true } : {}) }));
}

function readSubagentDetail(hub, { id, logPath, ...params }) {
  const call = listCalls(hub, params).find(c => c.id === id);
  if (!call || (logPath && logPath !== call.logPath)) return {
    ok: false, ...(call && logPath ? { invalidPath: true } : {}), error: '서브에이전트를 찾을 수 없습니다.',
  };
  const prompt = String(call.prompt || '').slice(0, 12_000);
  let revision;
  if (params.rows) {
    const stat = call.logPath && fs.statSync(call.logPath, {throwIfNoEntry:false});
    const stamp = [params.termId, params.sessionId, params.expectedStartedAt, id, call.startedAt,
      call.status, prompt, call.lastMessage, call.logPath, stat?.ino, stat?.size, stat?.mtimeMs, stat?.ctimeMs];
    revision = fingerprint(JSON.stringify(stamp)).slice(0,22);
    if (revision === params.revision) return { ok:true, unchanged:true, revision };
  }
  const events = [];
  let latest = '';
  readEvents(call.logPath, {}, e => {
    if (e.type === 'assistant' && e.text) latest = e.text;
    if (e.type === 'call' || e.type === 'result') {
      events.push({ id: e.id, ts: e.ts, type: e.type === 'call' ? 'tool' : 'result',
        tool: e.tool, text: outputText(e.input ?? e.output).slice(0, 4000) });
    }
    if (events.length > 100) events.shift();
  }, 500_000);
  const lastMessage = (call.status !== 'running' && call.lastMessage) || latest || call.lastMessage || '';
  return { ok: true, prompt, events, lastMessage: lastMessage.slice(0, 12_000), status: call.status, ...(revision && { revision }) };
}

function recordHook(hub, data) {
  const term = getTerm(hub, data.termId);
  if (!term) return;
  if (safeId(data.sessionId)) {
    const linked = parentSession(hub, term);
    if (linked && linked !== data.sessionId) return;
    if (!linked) term._subagentSessionId = data.sessionId;
  }
  const state = scopeFor(hub, { termId: data.termId });
  if (!state) return;
  applyEvent(state, data.event, state.agent);
  return { type: 'hook-event', termId: String(term.id), sessionId: state.sessionId };
}

module.exports = { createSubagentSummary, listSubagents, readSubagentDetail, recordHook };
