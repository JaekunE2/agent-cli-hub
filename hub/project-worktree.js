'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Never create or reuse a workspace through a link to another directory.
function localFolder(root, candidate) {
  const relative = path.relative(root, candidate);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return false;
  let current = root;
  try {
    for (const part of relative.split(path.sep)) {
      current = path.join(current, part);
      const stat = fs.lstatSync(current);
      if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
    }
    return path.relative(path.join(fs.realpathSync.native(root), relative), fs.realpathSync.native(candidate)) === '';
  } catch (error) { return error.code === 'ENOENT'; }
}

async function reusable(git, cwd, dir, branch, base, canAdvance) {
  const [list, status, id, common] = await Promise.all([
    git(cwd, ['worktree', 'list', '--porcelain', '-z']),
    git(dir, ['status', '--porcelain=v1', '-z', '-uall']),
    git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir', '--show-toplevel', 'HEAD']),
    git(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir']),
  ]);
  if (!list.ok || !status.ok || status.stdout || !id.ok || !common.ok) return false;
  const [repo, root, commit] = id.stdout.trimEnd().split(/\r?\n/);
  if (repo !== common.stdout.trimEnd() || !root || path.relative(root, dir) || !commit) return false;
  const registered = list.stdout.split('\0\0').some(record => {
    const [line, head, ref, flag] = record.split('\0');
    return !flag && line.startsWith('worktree ') && path.relative(dir, line.slice(9)) === ''
      && head === 'HEAD ' + commit && ref === 'branch refs/heads/' + branch;
  });
  if (!registered || commit === base) return registered;
  // Publication can advance HEAD between checkout and dispatch. Never reset a task branch.
  if (!canAdvance || !(await git(dir, ['merge-base', '--is-ancestor', commit, base])).ok || !canAdvance()) return false;
  const ff = await git(dir, ['merge', '--ff-only', '--no-autostash', '--no-overwrite-ignore', base], 15000);
  return ff.ok && reusable(git, cwd, dir, branch, base);
}

// Read-only preflight is independent. Keep publication in the caller's single folder lock.
async function prepareAll(tasks, prepare) {
  const entries = [];
  for (let i = 0; i < tasks.length; i += 3) {
    const batch = tasks.slice(i, i + 3);
    const results = await Promise.all(batch.map(prepare));
    for (const [j, task] of batch.entries()) {
      const r = results[j];
      if (!r.ok) return { error: r.error };
      if (task.mergeCommit && task.mergeCommit !== r.commit) {
        return { error: '격리 폴더에 검토 이후 변경된 파일이 있습니다. 다시 검토하세요.' };
      }
      entries.push({ id: task.id, title: task.title, commit: r.commit, reason: task.mergeApprovalNote });
    }
  }
  return { entries };
}

module.exports = { localFolder, reusable, prepareAll };
