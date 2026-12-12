'use strict';

// Use observed transitions only. No message bodies, paths, provider credentials or inferred past activity.
function append(task, phase, at = Date.now(), repeat = false) {
  const history = task.timeline || [];
  const last = history.at(-1);
  if (!repeat && phase === last?.phase) return false;
  const time = Math.max(last?.at || 0, Math.min(Number(at) || Date.now(), Date.now()));
  const agent = phase === 'writing' ? task.lastRun?.agent : phase === 'review' ? task.reviewExecution?.agent : '';
  task.timeline = [...history.slice(-79), { phase, at: time, ...(agent && { agent }) }];
  return true;
}

function phase(task, project, prior, newRun) {
  if (task.stage === 'done') return 'done';
  if (task.launchBlock || task.reviewPaused) return 'paused';
  if (task.stage === 'planned') {
    if (task.autoExclude || (!project.autopilot && !task.leaderTurnId)) return 'planned';
    if ((task.prerequisites || task.after).some(id => !project.tasks.some(t => t.id === id && t.stage === 'done'))) return 'dependency';
    if (project.tasks.some(t => t.parentId === task.id && !t.autoExclude && t.stage !== 'done')) return 'children';
    return task.dispatchWait?.type || 'ready';
  }
  const status = task.reviewStatus;
  if (!newRun && status === 'awaiting-input' && prior?.timeline?.at(-1)?.phase === 'reply-queued') return 'reply-queued';
  if (status === 'awaiting-input' || status === 'retry-queued' || status.startsWith('merge-')) return status;
  if (task.stage === 'review') {
    if (task.reviewRun?.retryAt > Date.now()) return 'backoff';
    return task.reviewRun?.started ? 'review' : 'review-queued';
  }
  if (newRun) return task.lastRun?.apiWaitingForPrompt ? 'awaiting-input' : 'starting';
  if (prior?.stage === 'doing' && !prior.reviewPaused && prior.reviewStatus !== 'awaiting-input') {
    return prior.timeline?.at(-1)?.phase || 'starting';
  }
  return task.retryCount ? 'repair' : 'starting';
}

function record(task, project, prior, newRun) {
  if (prior?.timeline) task.timeline = prior.timeline;
  const times = prior?.earlyTimes || [];
  const ended = !task.earlyReview && prior?.earlyReview?.filter(g => g.startedAt && g.finishedAt)
    .map(g => ({ at: g.startedAt, end: g.finishedAt }));
  if (times.length || ended?.length) task.earlyTimes = [...times, ...(ended || [])].slice(-24);
  if (!prior && task.stage === 'done' || (prior && !task.timeline && !newRun && prior.stage === task.stage
    && prior.reviewStatus === task.reviewStatus && !task.dispatchWait)) return;
  append(task, phase(task, project, prior, newRun), project.updatedAt, newRun);
}

module.exports = { record, append };
