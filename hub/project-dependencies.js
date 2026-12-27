'use strict';

// Child cards need the parent's external inputs. A parent may itself list a
// child as an input to its final review; never feed that edge back to the child.
function dependencies(task, byId) {
  if (!task.parentId) return task.after || [];
  const parents = row => {
    const seen = new Set();
    while (row?.parentId && !seen.has(row.parentId)) {
      seen.add(row.parentId);
      row = byId.get(row.parentId);
    }
    return seen;
  };
  const needs = new Set(task.after || []);
  for (const id of parents(task)) {
    for (const dep of byId.get(id)?.after || []) {
      if (!parents(byId.get(dep)).has(id)) needs.add(dep);
    }
  }
  return [...needs];
}

function children(project) {
  const grouped = new Map();
  for (const task of project.tasks) {
    if (!task?.parentId || task.autoExclude || !(project.autopilot || task.leaderTurnId)) continue;
    if (!grouped.has(task.parentId)) grouped.set(task.parentId, []);
    grouped.get(task.parentId).push(task);
  }
  return grouped;
}

function rollups(project) {
  const index = new Map(project.tasks.map(t => [t.id, t]));
  const ready = [];
  for (const [id, subs] of children(project)) {
    const parent = index.get(id);
    if (parent?.stage !== 'planned' || parent.autoExclude || parent.launchBlock || parent.reviewPaused
      || !(project.autopilot || parent.leaderTurnId)) continue;
    if (subs.every(t => t.stage === 'done') && dependencies(parent, index).every(dep => index.get(dep)?.stage === 'done')) {
      ready.push(parent);
    }
  }
  return ready;
}

module.exports = { dependencies, children, rollups };
