'use strict';

const { randomUUID } = require('node:crypto');
const { snapshot, digest } = require('./project-early-snapshot');
const { reviewChecks } = require('./project-check-review');

function groupOf(items, files, target) {
  return { id: randomUUID(), target, queuedAt: Date.now(),
    items: items.map(item => ({ ...item, digest: digest(files.get(item.file)) })) };
}

async function checkGroup({ hub, project, task, group, inspect, files }) {
  const { items } = group;
  const groups = { parts: [items.map(row => row.id)], items };
  let recorded = !files;
  const persist = (start = false) => {
    const p = hub.projects.list().find(p => p.id === project.id);
    const t = p?.tasks.find(t => t.id === task.id);
    if (!p?.earlyChecks || t?.reviewPaused || !['doing', 'review'].includes(t?.stage)
      || t.worktreePath !== task.worktreePath || t.lastRun?.startedAt !== task.lastRun.startedAt
      || t.title !== task.title || t.detail !== task.detail
      || JSON.stringify(t.checks) !== JSON.stringify(task.checks)) throw new Error('review cancelled');
    const others = (t.earlyReview || []).filter(g => g.id !== group.id);
    if (start && (t.stage !== 'doing' || t.reviewStatus === 'awaiting-input')) throw new Error('writer changed');
    if (!start && !t.earlyReview?.some(g => g.id === group.id && !g.finishedAt)) throw new Error('review expired');
    hub.projects.save(p, { earlyReview: { taskId: t.id, batches: [...others, structuredClone(group)] } });
    hub.overviewStale?.();
  };
  try {
    if (files) {
      // Reserve the file before waiting on the shared reviewer limit.
      persist(true);
      recorded = true;
    }
    await reviewChecks(project, groups, async batch => {
      if (files) {
        group.startedAt = Date.now();
        persist(true);
      }
      return snapshot(group, files, dir => inspect(project, task, group, dir, batch, !files));
    }, () => {});
    group.ok = items.every(row => row.reusable && row.verdict === 'APPROVE');
  } catch {
    // A precheck is provisional. The normal gate will inspect this batch again.
    group.ok = false;
  }
  group.finishedAt = Date.now();
  if (recorded) persist();
}

module.exports = { groupOf, checkGroup };
