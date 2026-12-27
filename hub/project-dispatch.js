'use strict';

const { versionWorkspace } = require('./version-files');
const { overlap } = require('./project-ownership');
const { startProblem } = require('./project-baseline');

function owner(project, task, reserved = project.tasks) {
  if (!task.writePaths?.length) return;
  const folder = versionWorkspace(project, task.version);
  for (const other of reserved) {
    if (other.id === task.id || !['doing', 'review', 'merge'].includes(other.stage)
      || versionWorkspace(project, other.version) !== folder) continue;
    const file = overlap(task.writePaths, other.writePaths);
    if (file) return { type: 'owner', taskId: other.id, message: file + ' · ' + other.title + ' 반영 대기' };
  }
}

function select(project, ready, slots, base, useWorktrees) {
  const reserved = [...project.tasks];
  const candidates = [], waits = new Map();
  for (const t of ready) {
    const same = versionWorkspace(project, t.version) === project.cwd;
    const conflict = owner(project, t, reserved);
    const problem = same && useWorktrees && t.writePaths?.length!==0 && startProblem(t, base);
    if (conflict) waits.set(t.id, conflict);
    else if (problem) waits.set(t.id, { type: 'local', message: problem });
    else if (candidates.length < slots) {
      candidates.push(t);
      reserved.push({ ...t, stage: 'doing' });
    } else waits.set(t.id, { type: 'limit', message: '동시 실행 한도 대기' });
  }
  return { candidates, waits };
}

function record(hub, project, starts, waits) {
  if (!starts.size && project.tasks.every(t => !waits.has(t.id)
    || JSON.stringify(waits.get(t.id)) === JSON.stringify(t.dispatchWait))) return;
  const tasks = project.tasks.map(t => {
    const start = starts.get(t.id);
    if (start) return { ...t, stage: 'doing', ...start, dispatchWait: undefined };
    return waits.has(t.id) ? { ...t, dispatchWait: waits.get(t.id) } : t;
  });
  hub.projects.save({ ...project, tasks }, { dispatch: { starts, waits } });
  hub.overviewStale?.();
}

// Refill a slot after a failed checkout.
async function prepare(project, ready, slots, base, isolate, checkout) {
  const ordered = [...ready].sort((a, b) => (a.dispatchWait?.type === 'worktree') - (b.dispatchWait?.type === 'worktree'));
  const failed = new Set(), folders = new Map();
  for (let pass = 0; pass < 2; pass++) {
    const { candidates, waits } = select(project, ordered.filter(t => !failed.has(t.id)), slots, base, isolate);
    const before = failed.size;
    if (isolate) await Promise.all(candidates.map(async t => {
      if ((!t.worktreePath && t.writePaths?.length===0) || folders.has(t.id) || versionWorkspace(project, t.version) !== project.cwd) return;
      const dir = await checkout(t);
      if (dir) folders.set(t.id, dir);
      else failed.add(t.id);
    }));
    if (failed.size === before || pass) {
      for (const id of failed) waits.set(id, { type: 'worktree', message: '격리 작업 폴더와 기준 브랜치를 확인하세요.' });
      return { launchable: candidates.filter(t => !failed.has(t.id)), waits, folders };
    }
  }
}

module.exports = { select, prepare, owner, record };
