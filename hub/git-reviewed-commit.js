'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const stamp=require('./git-review-stamp');
const {addAll,checkedStaged,stagedNames}=require('./git-internal-paths');

module.exports=async function reviewed(root,git,expected,all,message){
  const key=all?'all':'staged';
  if(!expected?.[key])throw Error('검토 정보가 없습니다. 변경 목록을 새로고침하거나 파일을 직접 스테이지하세요.');
  const check=async()=>{
    if((await stamp(root,git,all))[key]!==expected[key])
      throw Error('검토한 변경 내용이 달라졌습니다. 새로고침 후 다시 확인하세요.');
  };
  const file=path.resolve(root,(await git(root,['rev-parse','--git-path','index'])).trimEnd());
  const lock=file+'.lock';
  // Reserve this worktree's real index while Git prepares a private copy.
  const handle=await fs.open(lock,'wx').catch(()=>{throw Error('다른 Git 작업이 진행 중입니다. 잠시 후 다시 시도하세요.');});
  let committed=false;
  try {
    await handle.close();
    const env={GIT_INDEX_FILE:lock};
    try { await fs.copyFile(file,lock); }
    catch(e){
      if(e.code!=='ENOENT')throw e;
      await git(root,['read-tree','--empty'],{env});
    }
    await check();
    if(all){
      await git(root,addAll,{env});
      // The private index must match the reviewed working tree, including
      // deletes and new files. Never commit a different staged snapshot.
      await git(root,['diff','--quiet','--no-ext-diff','--',':/',require('./git-internal-paths').exclude],{env})
        .catch(()=>{throw Error('검토 이후 인덱스가 달라졌습니다. 변경을 다시 확인하세요.');});
      await check();
    }
    if(!checkedStaged(await git(root,stagedNames,{env})).length)
      throw Error('커밋할 변경이 없습니다.');
    const out=await git(root,['commit','-m',message],{env,timeout:20000});
    committed=true;
    await fs.rename(lock,file).catch(()=>{throw Error('커밋은 생성됐지만 인덱스 반영에 실패했습니다. 다시 커밋하지 말고 index.lock을 확인하세요.');});
    return out;
  }finally{
    if(!committed)await fs.unlink(lock).catch(()=>{});
  }
};
