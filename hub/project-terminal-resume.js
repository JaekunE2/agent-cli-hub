'use strict';

const { freeSlots } = require('./project-capacity');
const { setWaiting } = require('./project-response');
const crypto = require('node:crypto');

function waiting(hub, term) {
  const link = term.meta?.projectTask;
  if (!link) return;
  const project = hub.projects?.list?.().find(p => p.id === link.projectId);
  const task = project?.tasks.find(t => t.id === link.taskId);
  if (task?.lastRun?.termId === term.id && task.stage === 'doing'
    && !task.reviewPaused && task.reviewStatus === 'awaiting-input') return { project, task, link };
}

function scope(task) {
  const value = [task.title, task.detail, task.checks, task.writePaths, task.prerequisites || task.after,
    task.version, task.lastRun?.startedAt, task.worktreePath];
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function followup(hub, term, accountKey) {
  const pending = waiting(hub, term);
  if (!pending) return;
  const { task, link } = pending;
  return { ...link, id: crypto.randomUUID(), sessionId: hub.termSessionId?.(term), version: task.version || '',
    cwd: term.cwd, agent: hub.agentOf(term), account: accountKey(term.account?.id), scope: scope(task) };
}

// Reserve synchronously across checkpointing and prompt delivery, including manual chat submissions.
function reserve(hub, term, lease) {
  const pending = waiting(hub, term);
  if (!pending) return true;
  const { project, task, link } = pending;
  if (term._projectSlot || !freeSlots(hub, project, task.id)) return false;
  term._projectSlot = true;
  const at = Date.now(), key = scope(task);
  lease.release = () => { term._projectSlot = false; };
  lease.accept = () => {
    const current = waiting(hub, term);
    if (!current || scope(current.task) !== key) return;
    term._projectDispatchedAt = at;
    term._projectBusySeen = true;
    term._idleStreak = 0;
    setWaiting(hub, current.project, current.task, '');
    hub.projects.markExecution?.(link, term.id, 'writing', at);
  };
  return true;
}

module.exports = { scope, reserve, followup };
