'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
module.exports=async({host,key,cwd},seedOnly=false)=>{
  a(/^native-ui-[a-z0-9]+$/i.test(path.basename(cwd)));
  const dir=fs.mkdtempSync(path.join(cwd,'git-case-'));
  a.equal(fs.realpathSync.native(dir),dir);
  const env={...process.env};
  for(const k of Object.keys(env))if(/^GIT_/i.test(k))delete env[k];
  Object.assign(env,{HOME:cwd,USERPROFILE:cwd,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'NUL',
    GIT_TERMINAL_PROMPT:'0',GIT_CEILING_DIRECTORIES:cwd});
  const git=(...args)=>execFileSync('git',['-c','user.name=Hub fixture','-c','user.email=test@example.invalid',
    '-c','core.autocrlf=false','-c','commit.gpgSign=false','-C',dir,...args],
    {cwd:dir,encoding:'utf8',windowsHide:true,env}).trimEnd();
  git('init','--quiet','--template=');
  a(fs.lstatSync(path.join(dir,'.git')).isDirectory());
  a.equal(path.resolve(git('rev-parse','--show-toplevel')),dir);
  const write=(name,body)=>fs.writeFileSync(path.join(dir,name),body);
  fs.mkdirSync(path.join(dir,'folder'));
  const file='folder/첫 작업 [1].txt';
  fs.appendFileSync(path.join(dir,'.git/config'),'\n[user]\n\tname = Hub fixture\n\temail = test@example.invalid\n[commit]\n\tgpgsign = false\n[core]\n\thooksPath = .git/empty-hooks\n\tautocrlf = false\n');
  write(file,'old\n');
  write('other','stable\n');
  write('example.cjs','module.exports = 1;\n');
  write('sample.json','{}\n');
  write('related.spec.cjs',"require('./example.cjs');\n");
  git('add','--','.');
  git('commit','-q','-m','처음');
  const first=git('rev-parse','HEAD');
  write('other','changed\n');
  git('commit','-qam','다음');
  const head=git('rev-parse','HEAD');
  write(file,'one\ntwo\n');
  git('add','--',file);
  write(file,'one\ntwo\nthree\n');
  write('new.txt','새 파일\n세 줄\n끝');
  write('.env','SAMPLE=fixture-only');
  write('binary.bin',Buffer.from([0,1,2]));
  const old=fs.readFileSync(path.join(dir,'.git/index'));
  if(seedOnly)return {dir};
  const result=await host.api('projects',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({name:'Git fixture',cwd:dir,agent:'codex',termIds:[],tasks:[]})});
  a.equal(result.status,200);
  const {project:{id}}=await result.json();
  return {id,file,git,head,first,dir,old,write};
};
