'use strict';

const { changes, checkPaths } = require('./project-baseline');
const { localFolder } = require('./project-worktree');
const active = new Map(), checked = new Map();
const keyOf = t => JSON.stringify([t.worktreePath, t.startBase?.commit, t.lastRun?.startedAt, t.writePaths]);

// Share in-flight reads with the prechecker, never with the final publication gate.
function scan(git, task) {
  const key = keyOf(task);
  if (!active.has(key)) {
    const read = (cwd, args) => git(cwd, ['--no-optional-locks', ...args]);
    const job = changes(read, task.worktreePath, task.startBase.commit).finally(() => active.delete(key));
    active.set(key, job);
  }
  return active.get(key);
}

function watch(hub, project, task, git, now = Date.now()) {
  if (!task.writePaths || !task.startBase?.commit || !task.lastRun?.startedAt || !task.worktreePath
    || task.stage !== 'doing' || task.reviewPaused || task.timeline?.at(-1)?.phase !== 'writing') return;
  const key = keyOf(task);
  if (now - checked.get(key) < 12000 || !localFolder(project.cwd, task.worktreePath)) return;
  if (checked.size >= 128) checked.delete(checked.keys().next().value);
  checked.set(key, now);
  return scan(git, task).then(files => {
    const note = {};
    const value = checkPaths(task, files, [], note) ? note : undefined;
    const p = hub.projects.list().find(x => x.id === project.id);
    const current = p?.tasks.find(t => t.id === task.id);
    if (!current || current.stage !== 'doing' || current.reviewPaused || keyOf(current) !== key
      || JSON.stringify(current.scopeAlert) === JSON.stringify(value)) return;
    hub.projects.save(p, { scopeAlert: { taskId: current.id, value } });
    hub.overviewStale?.();
  }).catch(() => {}); // A transient Git failure never clears a warning or approves the task.
}

module.exports = { scan, watch };
