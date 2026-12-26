'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const {exclude}=require('./git-internal-paths');

module.exports=async function guard(root,git,backup,target){
  const incoming=await git(root,['diff','--name-only','--no-renames','-z','--diff-filter=A',
    backup,target,'--','.',exclude]);
  const checked=new Set();
  for(const file of incoming.split('\0').filter(Boolean)){
    let cursor=root;
    const full=path.join(root,file);
    for(const part of file.split('/')){
      cursor=path.join(cursor,part);
      if(checked.has(cursor) && cursor!==full)continue;
      const st=await fs.lstat(cursor).catch(err=>{if(err.code!=='ENOENT')throw err;});
      if(!st)break;
      if(cursor===full || !st.isDirectory() || st.isSymbolicLink())
        throw Error('백업에 없는 파일 또는 폴더와 겹쳐 복원을 중단했습니다. '+file);
      checked.add(cursor);
    }
  }
};
