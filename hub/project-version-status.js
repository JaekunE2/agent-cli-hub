'use strict';

const path = require('node:path');
const fs = require('node:fs');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const { taskBranchId } = require('./project-git-meta');
const { localFolder } = require('./project-worktree');

// Do not hide the whole .hub-worktrees directory or modify the user's Git exclusions.
// Only a clean, registered checkout of an already published, completed task is exempt.
async function versionDirty(project, head) {
  const { cwd, tasks } = project;
  const git = async (args, dir = cwd) => (await exec('git', ['--no-optional-locks', ...args],
    { cwd: dir, timeout: 6000, windowsHide: true })).stdout;
  const status = ['status', '-z', '--ignore-submodules=none', '--no-renames'];
  const raw = await git([...status, '--porcelain=v1', '-unormal']);
  if (!raw || !fs.existsSync(path.join(cwd, '.hub-worktrees'))) return !!raw;
  const [details, list, refs, prefix] = await Promise.all([
    git([...status, '--porcelain=v1', '-uall']),
    git(['worktree', 'list', '--porcelain', '-z']),
    git(['for-each-ref', '--merged=' + head, '--format=%(refname) %(objectname)', 'refs/heads/hub-task/']),
    git(['rev-parse', '--show-prefix']),
  ]);
  const allowed = new Set(tasks.filter(t => t.stage === 'done').map(t => taskBranchId(t.id)));
  const merged = new Set(refs.split(/\r?\n/));
  const folders = new Map(list.split('\0\0').map(row => {
    const [name, commit, ref, flag] = row.split('\0');
    return [path.resolve(name.slice(9)), { commit: commit?.slice(5), ref: ref?.slice(7), flag }];
  }));
  const root = '?? ' + prefix.trimEnd() + '.hub-worktrees/task-';
  const rows = details.split('\0').filter(Boolean);
  async function clean(row) {
    const id = row.slice(root.length, -1);
    if (!row.startsWith(root) || !row.endsWith('/') || !allowed.has(id)) return false;
    const dir = path.resolve(cwd, '.hub-worktrees', 'task-' + id);
    const branch = 'hub-task/' + id;
    const tree = folders.get(dir);
    if (tree?.ref !== 'refs/heads/' + branch || tree.flag || !merged.has(tree.ref + ' ' + tree.commit)
      || !localFolder(cwd, dir)) return false;
    const lines = (await git([...status, '--porcelain=v2', '--branch', '-unormal'], dir)).split('\0');
    return lines.includes('# branch.oid ' + tree.commit) && lines.includes('# branch.head ' + branch)
      && lines.every(s => !s || s.startsWith('# '));
  }
  for (let i = 0; i < rows.length; i += 4) {
    if (!(await Promise.all(rows.slice(i, i + 4).map(clean))).every(Boolean)) return true;
  }
  return !rows.length;
}

module.exports = { versionDirty };
