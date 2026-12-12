'use strict';

const { spawnTools } = require('./subagent-events');

// Count only native spawn events from the current attempt. A linked Hub task is a separate writer.
function summary(items, since, now = Date.now()) {
  const calls = items.filter(row => !row.daemon && spawnTools.test(row.tool)
    && row.startedAt >= since && row.startedAt <= now);
  if (!calls.length) return;
  const events = [];
  let active = 0, done = 0;
  for (const row of calls) {
    if (row.status === 'running') active++;
    if (row.status === 'done') done++;
    const end = row.finishedAt || (row.status === 'running' ? now : 0);
    if (end > row.startedAt) events.push([row.startedAt, 1], [end, -1]);
  }
  let peak = active, concurrent = 0;
  for (const [, n] of events.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    concurrent += n;
    peak = Math.max(peak, concurrent);
  }
  return { observed: calls.length, active, done, peak };
}

function observe(hub, term) {
  const { projectId, taskId } = term.meta.projectTask;
  const p = hub.projects.list().find(p => p.id === projectId);
  const task = p?.tasks.find(t => t.id === taskId);
  if (!p?.nativeChecks || task?.stage !== 'doing' || task.reviewPaused
    || task.lastRun?.termId !== term.id || !task.lastRun.startedAt) return;
  try {
    const items = require('./subagent-monitor').listSubagents(hub, { termId: String(term.id) });
    const data = summary(items, task.lastRun.startedAt);
    if (!data || JSON.stringify(data) === JSON.stringify(task.nativeActivity)) return;
    hub.projects.save(p, { nativeActivity: { taskId, data } });
    hub.overviewStale?.();
  } catch (e) { console.warn('[project-subagents]', e.code || e.name); }
}

module.exports = { summary, observe };
