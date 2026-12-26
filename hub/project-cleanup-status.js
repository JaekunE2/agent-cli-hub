'use strict';
const path=require('node:path');
const {localFolder,reusable}=require('./project-worktree');
const {metadata,taskBranchId}=require('./project-git-meta');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const git=(cwd,args)=>exec('git',args,{cwd,windowsHide:true,timeout:6000})
  .then(r=>({ok:true,stdout:r.stdout}),()=>({ok:false,stdout:''}));

// Read only. Even a clean, merged branch is never removed automatically.
module.exports=async function cleanup(hub,p,t){
  const folder=t.worktreePath, id=taskBranchId(t.id);
  const dir=path.join(p.cwd,'.hub-worktrees','task-'+id);
  const unknown='소유 관계 확인 필요';
  if(!folder || !localFolder(p.cwd,folder))return unknown;
  const active=()=>[...hub.terms.values()].some(term=>{
    if(term.exited!==null)return false;
    const task=term.meta?.projectTask;
    if(task?.projectId===p.id && task.taskId===t.id)return true;
    if(!term.cwd)return false;
    const rel=path.relative(dir,term.cwd);
    return !rel || !path.isAbsolute(rel)&&rel.split(path.sep)[0]!=='..';
  }) || hub.projects.list().some(x=>x.tasks.some(y=>y.worktreePath===folder &&
    (x.id!==p.id || y.id!==t.id || y.stage!=='done' || hub.structuredChat?.wait?.(y.lastRun?.apiChatId))));
  if(active())return '사용 중';
  const [repo,base,status]=await Promise.all([metadata(git,folder),metadata(git,p.cwd),
    git(folder,['status','--porcelain=v1','-z','-uall'])]);
  if(!base || !repo || repo.repo!==base.repo || path.relative(repo.root,dir) ||
     repo.prefix!==base.prefix || !status.ok)return unknown;
  if(status.stdout)return '로컬 변경 있음';
  if(!await reusable(git,p.cwd,dir,'hub-task/'+id,repo.commit))return unknown;
  if(!(await git(p.cwd,['merge-base','--is-ancestor',repo.commit,base.commit])).ok)return '미반영 커밋 확인 필요';
  return active()?'사용 중':'정리 후보 · 병합 확인, 로컬 변경 없음';
};
