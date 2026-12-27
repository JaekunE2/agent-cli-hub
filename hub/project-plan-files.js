'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const {scopeDigest}=require('./project-scope-digest');
const {paths}=require('./project-ownership');

async function inspect(root,scope){
  const files=new Set();
  let size=0,nodes=0;
  async function walk(name){
    const file=path.join(root,name);
    if(++nodes>1024)throw Error('계획의 담당 경로를 더 좁게 지정하세요.');
    const stat=await fs.lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e;});
    if(stat?.isSymbolicLink())throw Error('연결 경로 대신 실제 담당 파일을 지정하세요.');
    if(stat?.isDirectory()){
      if(path.relative(file,await fs.realpath(file)))throw Error('담당 폴더 위치를 확인하세요.');
      for(const child of await fs.readdir(file))await walk(paths([path.join(name,child)])[0]);
    }else{
      size+=stat?.size||0;
      if(size>64*1024*1024)throw Error('계획 검토 대상이 64 MiB를 넘습니다. 담당 경로를 나누세요.');
      files.add(name);
    }
  }
  for(const name of paths(scope)){
    let parent=root;
    for(const part of name.split('/').slice(0,-1)){
      parent=path.join(parent,part);
      const st=await fs.lstat(parent).catch(e=>{if(e.code!=='ENOENT')throw e;});
      if(st?.isSymbolicLink())throw Error('연결된 상위 폴더는 담당 경로로 지정할 수 없습니다.');
      if(!st)break;
    }
    await walk(name);
  }
  return scopeDigest(root,files);
}

async function stamp(cwd,scopes){
  const root=await fs.realpath(cwd);
  const git=async()=>exec('git',['rev-parse','--show-toplevel','HEAD','--symbolic-full-name','HEAD'],
    {cwd:root,windowsHide:true,timeout:5000}).then(r=>r.stdout.trim()).catch(e=>{
      if(e.code===128 && /not a git repository|unknown revision|ambiguous argument 'HEAD'/.test(e.stderr))return '';
      throw Error('Git 기준을 확인할 수 없습니다.');
    });
  const head=await git();
  const files=[];
  for(const scope of scopes)files.push(await inspect(root,scope));
  if(head!==await git())throw Error('확인 중 Git 기준이 변경됐습니다. 다시 요청하세요.');
  return {root,head,files};
}
module.exports={stamp,inspect};
