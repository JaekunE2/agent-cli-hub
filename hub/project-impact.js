'use strict';
const path=require('node:path');
const {promisify}=require('node:util');
const run=promisify(require('node:child_process').execFile);
const {projectRoot}=require('./project-context');

module.exports=async function impact(cwd,file) {
  const root=await projectRoot(cwd);
  if(!root) return {git:false};
  const git=(...args)=>run('git',args,{cwd:root,windowsHide:true,timeout:5000,maxBuffer:1048576,
    env:{...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1',GIT_LITERAL_PATHSPECS:'1'}});
  const split=s=>s.split('\0').filter(Boolean);
  const diff=['diff','--no-ext-diff','--no-textconv'];
  const [changes,check]=await Promise.all([
    git(...diff,'--name-only','-z','HEAD','--'),
    git(...diff,'--check','HEAD','--').then(()=>[]).catch(e=>{
      if(e.code!==2) return null;
      return e.stdout.split(/\r?\n/).map(s=>s.match(/^(.+:\d+): /)?.[1]).filter(Boolean);
    })
  ]);
  const changed=split(changes.stdout);
  const regression=await require('./project-regression')(root,changed);
  const files=file?[file]:changed;
  const names=[...new Set(files.map(f=>path.parse(f).name).filter(n=>n.length>=3 && n.length<=120 && !/[\r\n]/.test(n)))];
  let refs=[];
  if(names.length) {
    const search=await git('grep','--no-textconv','-I','-l','-z','-F',...names.slice(0,30).flatMap(n=>['-e',n]),'--')
      .catch(e=>{if(e.code===1)return {stdout:''};return null;});
    refs=search?split(search.stdout).filter(f=>!files.includes(f)):null;
  }
  return {git:true,regression,files,refs:refs?.slice(0,100)??null,more:(refs?.length||0)>100||names.length>30,check};
};
