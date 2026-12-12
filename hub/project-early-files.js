'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { scan } = require('./project-scope-watch');
const { checkInputs, fingerprints, scopedFile } = require('./project-check-evidence');
const { layout } = require('./project-check-batches');
const { createVerification } = require('./project-check-review');
const { localFolder } = require('./project-worktree');
const scanned = new Map();

function readyFiles(project, task) {
  if (!project.earlyChecks || !task.checks || !task.startBase?.commit || !task.worktreePath
    || !task.lastRun?.startedAt || task.reviewPaused || task.stage !== 'doing'
    || task.timeline?.at(-1)?.phase !== 'writing' || !localFolder(project.cwd, task.worktreePath)) return;
  const active = task.earlyReview?.filter(group => !group.finishedAt).length || 0;
  const limit = Math.min(4, project.maxConcurrent || 2) - active;
  if (limit < 1) return;
  const tried = new Set(task.earlyReview?.flatMap(group => group.items.map(item => item.file)));
  const files = new Map();
  const stamps = [];
  for (const file of task.checks.map(scopedFile)) {
    if (!file || tried.has(file) || !task.writePaths?.includes(file)) continue;
    const stat = fs.lstatSync(path.join(task.worktreePath, file), { throwIfNoEntry: false });
    if (stat?.isFile() && stat.mtimeMs >= task.lastRun.startedAt && Date.now() - stat.mtimeMs >= 1800) {
      files.set(file, null);
      stamps.push([file, stat.mtimeMs, stat.size]);
    }
  }
  if (!files.size) return;
  // Avoid a full git status on every sweep for ignored files or unchanged checkouts.
  const key = JSON.stringify([task.worktreePath, task.lastRun.startedAt, stamps]);
  if (Date.now() - scanned.get(key) < 20000) return;
  if (scanned.size >= 128) scanned.delete(scanned.keys().next().value);
  scanned.set(key, Date.now());
  return { files, limit };
}

async function collect(hub, project, task, target, git, { files, limit }) {
  const { prefix } = task.startBase;
  const changed = new Set(await scan(git, task));
  for (const file of files.keys()) if (!changed.has((prefix || '') + file)) files.delete(file);
  if (!files.size) return [];
  const values = await fingerprints(hub, project, task, target, task.worktreePath, git, files);
  const { items } = createVerification(project, task);
  checkInputs(items, values, task.checkProof);
  const eligible = items.filter(item => item.file && files.get(item.file)?.length && !files.get(item.file).includes(0));
  return layout({ adaptive: true, items: eligible }, limit);
}

module.exports = { readyFiles, collect };
