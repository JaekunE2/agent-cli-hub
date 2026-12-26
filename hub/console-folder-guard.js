'use strict';
const { checkBound, checkWrite } = require('./console-scope');
const { WorkspaceError } = require('./workspace-paths');
const { nativeFolderKey } = require('./workspace-execution');

function targets(hub, liveSessions, resolveMany) {
  const running = [...hub.terms.values()].filter(t => t.exited === null && t.pid);
  const matches = hub.workspaceExecution.contextMatcher();
  if (!matches) return { managed: running.filter(t => t.meta?.workspaceFolders), native: [] };

  // Match candidates in one pass. The PID owner is checked again before writing.
  const live = liveSessions();
  const keys = live.map(s => nativeFolderKey('claude', s.sessionId));
  const sessions = resolveMany([...running.map(t => `term:${t.id}`), ...keys], { summaryOnly: true });
  const managed = running.filter((t, i) => t.meta?.workspaceFolders || matches(sessions[i] || {
    termKey: `term:${t.id}`, generation: t.meta?.spawnedAt,
  }));
  const native = live.filter((s, i) => keys[i] && matches(sessions[running.length + i] || { nativeKey: keys[i] }));
  return { managed, native };
}

module.exports = function consoleCaller(hub, pid, liveSessions, resolveMany, scope = {}) {
  const bound = new Map();
  const check = () => checkBound(hub, bound);

  async function guard() {
    check();
    const { managed, native } = targets(hub, liveSessions, resolveMany);
    if (!managed.length && !native.length) return;
    const scopes = managed.map(t => ({ pid: t.pid, startedAt: t.startedAt || t.meta?.spawnedAt,
      sessionId: hub.termSessionId(t) || undefined }));
    const result = await hub.helperCall({ op: 'list' });
    if (result?.ok === false || !Array.isArray(result?.consoles)) throw new WorkspaceError(503, 'WORKSPACE_UNAVAILABLE', '콘솔 프로세스를 확인하지 못했습니다.');
    const pids = new Set([pid, scope.target?.expectedConsolePid, ...(result.consoles.find(c => c.id === pid || c.pids.includes(pid))?.pids || [])]);
    managed.forEach((term, i) => {
      if (pids.has(scopes[i].pid) || pids.has(term.pid)) bound.set(term, scopes[i]);
    });
    check();
    for (const term of bound.keys()) await hub.workspaceExecution.guardTerm(term);
    for (const s of native) {
      if (pids.has(s.pid) && !managed.some(t => pids.has(t.pid) && hub.termSessionId(t) === s.sessionId)) {
        await hub.workspaceExecution.guardNative(nativeFolderKey('claude', s.sessionId));
      }
    }
  }

  return async args => {
    if (args.op !== 'send') return hub.helperCall({ pid, ...args });
    try {
      if (hub.workspaceExecution) await guard();
      const verify = () => { check(); scope.verify?.(); };
      verify();
      const result = checkWrite(await hub.helperCall({ pid, ...args, ...scope.target }, verify));
      scope.attempted = true;
      return result;
    } catch (err) {
      if (err instanceof WorkspaceError) err.delivery = scope.attempted ? 'unconfirmed' : err.delivery || 'not-sent';
      throw err;
    }
  };
};
