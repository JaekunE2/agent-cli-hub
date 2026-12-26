'use strict';

const { freeSlots, queuedRetry } = require('./project-capacity');

const sending = new Set();

async function retryTask(hub, projectId, taskId, send) {
  const get = () => hub.projects.list().find(x => x.id === projectId);
  const project = get();
  const task = project?.tasks.find(t => t.id === taskId);
  const key = projectId + ':' + taskId;
  if (project?.pausedAt || !task || !queuedRetry(task) || (!project.autopilot && !task.leaderTurnId)
    || sending.has(key) || !freeSlots(hub, project) || hub.isProjectTaskStarting?.(projectId, taskId)
    || (task.prerequisites || task.after)?.some(id => !project.tasks.some(t => t.id === id && (t.stage === 'done'
      || (task.worktreePath && t.worktreePath && t.reviewStatus === 'merge-pending'))))) {
    return { approved: false, retried: false, queued: true, started: [] };
  }
  const reason = task.reviewNote;
  const retries = Number(task.retryCount || 0);
  const retryCount = retries + 1;
  // Reserve synchronously before touching a CLI or awaiting an API.
  hub.projects.save({ ...project, tasks: project.tasks.map(t => t.id === taskId
    ? { ...t, stage: 'doing', reviewStatus: 'rejected', retryCount } : t) });
  sending.add(key);
  hub.overviewStale?.();
  try {
    await send(hub, projectId, task, reason, retryCount, task.lastSessionId);
    return { approved: false, retried: true, retryCount, reason, started: [] };
  } catch (e) {
    const latest = get();
    const error = '수정 지시 전달 실패: ' + (e.message || e);
    if (latest) hub.projects.save({ ...latest, tasks: latest.tasks.map(t =>
      t.id === taskId && t.stage === 'doing' && t.retryCount === retryCount
        ? { ...t, reviewPaused: true, reviewStatus: 'error', reviewNote: error + '\n\n' + reason, retryCount: retries } : t) });
    hub.overviewStale?.();
    return { approved: false, retried: false, error, started: [] };
  } finally {
    sending.delete(key);
  }
}

module.exports = { retryTask, sending };
