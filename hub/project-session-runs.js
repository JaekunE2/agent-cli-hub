'use strict';
module.exports = function projectSessionRuns(hub, project, saved = hub.projects.sessionRuns?.(project.id) || []) {
  const runs = new Map(saved.map(run => {
    const doc = hub.index.get(run.sessionId);
    return [run.sessionId, { ...run, updatedAt: doc?.mtime || 0, status: 'record' }];
  }));
  for (const task of project.tasks) {
    const sessionId = task.lastRun?.apiChatId;
    if (sessionId && !runs.has(sessionId)) runs.set(sessionId, {
      sessionId, taskId: task.id, agent: task.lastRun.agent, status: 'record',
    });
  }
  for (const term of hub.terms.values()) {
    if (term.meta?.projectTask?.projectId !== project.id) continue;
    const info = hub.termInfo(term);
    const sessionId = info.sessionId || hub.projectRecord?.(term) || hub.termSessionId?.(term);
    const key = sessionId || `term:${term.id}`;
    const previous = runs.get(key);
    // A resumed conversation remains one history entry, with its newest terminal.
    if (previous?.startedAt > info.startedAt) continue;
    runs.set(key, { ...previous, sessionId, termId: String(term.id), taskId: term.meta.projectTask.taskId,
      agent: info.agent, account: info.account?.id, accountLabel: info.account?.label,
      model: info.model, startedAt: info.startedAt, status: info.exited === null ? info.status : 'exited' });
  }
  return [...runs.values()];
};
