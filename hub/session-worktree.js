'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { localFolder } = require('./project-worktree');
const { assertOutside } = require('./git-internal-paths');
const exec = require('node:util').promisify(require('node:child_process').execFile);

async function git(cwd, ...args) {
  const { stdout } = await exec('git', args, { cwd, windowsHide:true, timeout:30000, maxBuffer:2*1024*1024 });
  return stdout.trimEnd();
}

async function create(cwd, copyTracked = false) {
  if (!cwd) throw Error('격리할 작업 폴더를 선택하세요.');
  const info = await git(cwd, 'rev-parse','--show-toplevel','--show-prefix','HEAD','--path-format=absolute','--git-dir','--git-common-dir')
    .catch(()=>{ throw Error('커밋이 있는 Git 작업 폴더를 선택하세요.'); });
  const [root, prefix, base, dir, common] = info.split(/\r?\n/);
  assertOutside(root);
  if (!common || path.relative(dir,common)) throw Error('연결된 워크트리입니다. 원본 저장소에서 격리를 시작하세요.');
  const rel = prefix.replace(/\/$/, '');
  if (rel && await git(root,'cat-file','-t',base+':'+rel).catch(()=>'') !== 'tree')
    throw Error('선택한 하위 폴더가 현재 커밋에 없습니다. 저장소 루트에서 시작하세요.');
  const stamp = new Date().toISOString().replace(/\D/g,'').slice(0,14);
  const branch = 'hub-branch-'+stamp+'-'+randomBytes(5).toString('hex');
  const wtRoot = path.join(root,'.hub-worktrees',branch);
  const branchCwd = path.join(wtRoot,rel);
  if (!localFolder(root,wtRoot)) throw Error('격리 작업 폴더의 연결 경로를 확인하세요.');
  const stash = copyTracked && await git(root,'stash','create');
  await fs.mkdir(path.dirname(wtRoot),{recursive:true});
  await git(root,'worktree','add','-b',branch,wtRoot,base);
  const work = {root,wtRoot,branchCwd,branch,base};
  try {
    if (stash) {
      if (await git(root,'rev-parse',stash+'^1') !== base) throw Error('작업 기준이 변경되었습니다.');
      await git(wtRoot,'stash','apply',stash);
    }
    if (!localFolder(root,branchCwd) || !(await fs.stat(branchCwd)).isDirectory())
      throw Error('격리 폴더를 확인할 수 없습니다.');
    return work;
  } catch (err) {
    if (!await rollback(work)) throw Error('격리 준비 실패 · 변경 확인이 필요한 폴더 '+wtRoot);
    throw err;
  }
}

const rollback = require('./session-worktree-rollback')(git);
module.exports = { create, rollback };
