'use strict';
const fs=require('node:fs');
const path=require('node:path');

// Read only branch tips and their ancestry. --all would include private Hub backups.
module.exports=async function history(root,ref,run,localOnly=false,skip=0,after='') {
  if (!Number.isSafeInteger(skip) || skip<0 || skip>1000000 ||
      (skip && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(after))) throw Error('Invalid history cursor.');
  if (!path.isAbsolute(root) || !fs.existsSync(path.join(root,'.git')))
    throw Error('Git 작업 폴더를 다시 확인하세요.');
  if (ref && (!/^refs\/(heads|remotes)\//.test(ref) || /[\x00-\x20~^:?*\[\\]|\.\.|@\{/.test(ref)))
    throw Error('브랜치 이름을 확인하세요.');
  const git=(...args)=>run('git',args,{cwd:root,timeout:8000,env:{GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'}});
  const [refs,log]=await Promise.all([
    git('for-each-ref','--sort=-committerdate','--format=%(objectname)%00%(refname)%00%(symref)%00%(if)%(worktreepath)%(then)1%(end)%00%(committerdate:unix)%00%(subject)','refs/heads','refs/remotes'),
    git('log','--topo-order','-n',skip?'82':'81','--skip='+Math.max(0,skip-1),'--no-show-signature','--no-patch','--decorate=full',
      '-z','--format=%H%x00%h%x00%P%x00%an%x00%at%x00%s%x00%b%x00%D',
      ...(ref ? [ref] : ['--branches',...(localOnly?[]:['--remotes']),'--ignore-missing','HEAD']),'--')
  ]);
  const branches=[];
  const tips=new Map();
  for(const line of refs.stdout.trimEnd().split(/\r?\n/)){
    const [hash,id,symbolic,attached,seconds,subject]=line.split('\0');
    if(!id || symbolic) continue;
    const remote=id.startsWith('refs/remotes/');
    const name=id.replace(/^refs\/(?:heads|remotes)\//,'');
    const branch={id,hash,name,remote};
    if (!remote && /^hub-task\/[a-f0-9]{8}$/.test(name)) {
      branch.subject=subject?.slice(0,240);
      branch.ts=Number(seconds)*1000;
      branch.attached=attached==='1';
    }
    branches.push(branch);
    if(!tips.has(hash)) tips.set(hash,[]);
    tips.get(hash).push(name);
  }
  if(ref && !branches.some(b=>b.id===ref)) throw Error('브랜치가 변경되었습니다. 새로고침하세요.');
  const fields=log.stdout.split('\0'),commits=[];
  for(let i=0;i+7<fields.length;i+=8){
    const [hash,short,parents,author,seconds,subject,message,decorations]=fields.slice(i,i+8);
    const tags=decorations.split(', ').filter(d=>d.startsWith('tag: refs/tags/')).map(d=>'태그 '+d.slice(15));
    commits.push({current:/(^|, )HEAD(?: -> |, |$)/.test(decorations),hash,short,parents:parents.split(' ').filter(Boolean),author,ts:Number(seconds)*1000,
      subject,body:message.trim().slice(0,4000),refs:[...(tips.get(hash)||[]),...tags]});
  }
  if (skip && commits.shift()?.hash!==after) throw Error('브랜치가 바뀌었습니다. 새로고침하세요.');
  return {ok:true,root,branches,commits:commits.slice(0,80),more:commits.length>80};
};
