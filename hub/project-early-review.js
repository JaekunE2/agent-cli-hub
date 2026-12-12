'use strict';

const { readyFiles, collect } = require('./project-early-files');
const { checkGroup, groupOf } = require('./project-early-batch');
const { reviewTarget } = require('./project-review-target');
const active = new Map();
const readers = new Map();
const keyOf = (p, task) => JSON.stringify([p.id, task.id, task.lastRun?.startedAt, task.worktreePath]);

function schedule(hub, project, task, git, inspect) {
  if (!project.earlyChecks || task.reviewPaused || !task.worktreePath || !task.lastRun) return;
  // A later file can settle while the first reader is still working.
  const key = keyOf(project, task) + ':' + (task.earlyReview?.length || 0);
  if (active.has(key)) return active.get(key);
  const pending = (task.earlyReview || []).filter(group => !group.finishedAt && !readers.has(group.id));
  let ready;
  try { if (!pending.length) ready = readyFiles(project, task); }
  catch { return; }
  if (!ready && !pending.length) return;
  const run = async () => {
    const target = reviewTarget(hub, project, task);
    if (!pending.length && !['claude', 'codex', 'agy', 'local', 'claude-api'].includes(target.agent)) return;
    const groups = pending.length ? structuredClone(pending) :
      (await collect(hub, project, task, target, git, ready)).map(items => groupOf(items, ready.files, target));
    await Promise.allSettled(groups.map(group => {
      const job = checkGroup({ hub, project, task, group, inspect, files: ready?.files })
        .finally(() => readers.delete(group.id));
      readers.set(group.id, job);
      return job;
    }));
  };
  const promise = Promise.resolve().then(run).catch(e => {
    console.warn('[project-early-review]', e.code || e.name);
  }).finally(() => active.delete(key));
  active.set(key, promise);
  return promise;
}

async function proofs(hub, project, task, git, inspect, batch) {
  if (!project.earlyChecks) return [];
  const groups = task.earlyReview.filter(g => !g.finishedAt && g.items.some(row =>
    batch.some(item => item.fingerprint === row.fingerprint)));
  if (groups.some(group => !readers.has(group.id))) {
    const saved = hub.projects.list().find(p => p.id === project.id)?.tasks.find(t => t.id === task.id);
    if (!saved || keyOf(project, saved) !== keyOf(project, task)) return [];
    await schedule(hub, project, saved, git, inspect);
  }
  else await Promise.allSettled(groups.map(g => readers.get(g.id)));
  const current = hub.projects.list().find(p => p.id === project.id)?.tasks.find(t => t.id === task.id);
  if (!current || keyOf(project, current) !== keyOf(project, task)) return [];
  return (current.earlyReview || []).filter(g => g.finishedAt && g.ok).flatMap(g => g.items);
}

module.exports = { schedule, proofs };
