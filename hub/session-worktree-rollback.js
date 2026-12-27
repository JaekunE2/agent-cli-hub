'use strict';

const path = require('node:path');
const { localFolder } = require('./project-worktree');

// Only the creator holds this ticket. Never recover it by matching a branch name.
module.exports = git => async function rollback(work, terms = new Map()) {
  if (!work || work.started) return false;
  const { root, wtRoot, branch, base } = work;
  const ref = 'refs/heads/'+branch;
  const registered = () => git(root,'worktree','list','--porcelain','-z');
  const active = () => [...terms.values()].some(t=>{
    if (t.exited != null || !t.cwd) return false;
    const rel = path.relative(wtRoot,t.cwd);
    return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+path.sep);
  });
  try {
    if (!localFolder(root,wtRoot) || active()) return false;
    const owned = (await registered()).split('\0\0').some(row=>{
      const [dir,head,name,flag] = row.split('\0');
      return dir.startsWith('worktree ') && !path.relative(wtRoot,dir.slice(9))
        && head==='HEAD '+base && name==='branch '+ref && !flag;
    });
    if (!owned || await git(wtRoot,'status','--porcelain','-z','--ignored','-uall','--ignore-submodules=none')) return false;
    if (active() || !localFolder(root,wtRoot)) return false;
    await git(root,'worktree','remove',wtRoot);
    if ((await registered()).split('\0').includes('branch '+ref)) return false;
    await git(root,'update-ref','-d',ref,base);
    return true;
  } catch { return false; }
};
