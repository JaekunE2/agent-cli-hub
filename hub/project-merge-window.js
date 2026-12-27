'use strict';

const { overlap } = require('./project-ownership');
const { versionWorkspace } = require('./version-files');

// Only wait briefly for reviews that can join this batch. A worker still
// writing, waiting for input or retrying should never delay publication.
function mergeDelay(project, approved, queuedAt, now = Date.now()) {
  const remaining = Math.min(750, (queuedAt || now) + 750 - now);
  if (remaining <= 0) return 0;
  const done = new Set(project.tasks.filter(t => t.stage === 'done').map(t => t.id));
  const active = project.tasks.some(t => t.worktreePath && !t.reviewPaused && !t.autoExclude && !approved.has(t.id)
    && ((t.stage === 'review' && t.reviewStatus === 'reviewing' && !(t.reviewRun?.retryAt > now))
      || (!queuedAt && t.stage === 'doing' && t.reviewStatus !== 'awaiting-input')));
  if (!active) return 0;
  const paths = [...approved.values()].flatMap(t => t.writePaths || []);
  for (const t of project.tasks) {
    if (t.stage !== 'planned' || t.autoExclude || t.launchBlock || t.reviewPaused) continue;
    const needs = (t.prerequisites || t.after || []).filter(id => !done.has(id));
    if (needs.length && needs.every(id => approved.has(id))) return 0;
    if (!needs.length && versionWorkspace(project, t.version) === project.cwd && overlap(t.writePaths, paths)) return 0;
  }
  // A recovered legacy approval has no timestamp yet. Let other recoveries register.
  return remaining;
}

module.exports = { mergeDelay };
