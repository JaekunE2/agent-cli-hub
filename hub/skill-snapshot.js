'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const ignored=new Set(['.git','node_modules','.venv']);
async function list(dir){
  const st=await fs.lstat(dir);
  if(st.isSymbolicLink()||!st.isDirectory())throw Error('스킬 폴더 링크는 검사할 수 없습니다.');
  return (await fs.readdir(dir)).filter(n=>!ignored.has(n)).sort();
}

// Expand collection folders without following links or descending into a skill's resources.
async function targets(root,relative,depth=0){
  const dir=path.join(root,relative);
  const names=await list(dir);
  if(names.includes('SKILL.md'))return [relative];
  if(depth>=6)return [];
  const found=[];
  for(const name of names){
    const st=await fs.lstat(path.join(dir,name));
    if(st.isDirectory()&&!st.isSymbolicLink())
      found.push(...await targets(root,path.join(relative,name),depth+1));
  }
  return found;
}

async function snapshot(src){
  const hash=createHash('sha256'),files=[];
  let remaining=16*1024*1024,count=0;
  async function walk(dir){
    for(const name of await list(path.join(src,dir))){
      const rel=path.join(dir,name),file=path.join(src,rel);
      const st=await fs.lstat(file);
      if(st.isSymbolicLink()||(!st.isFile()&&!st.isDirectory())||++count>600||(remaining-=st.size)<0)
        throw Error('링크 또는 대용량 스킬은 검사할 수 없습니다.');
      const data=st.isFile()?await fs.readFile(file):null;
      hash.update(JSON.stringify([rel,data?.length??null]));
      if(data)hash.update(data);
      files.push({rel,data});
      if(!data)await walk(rel);
    }
  }
  await walk('');
  return {hash:hash.digest('hex'),async copy(dest){
    await fs.mkdir(dest,{recursive:true});
    for(const {rel,data} of files){
      const file=path.join(dest,rel);
      if(data)await fs.writeFile(file,data);
      else await fs.mkdir(file);
    }
  }};
}
module.exports={targets,snapshot};
