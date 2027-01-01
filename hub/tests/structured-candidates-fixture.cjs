'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const exe=execFileSync(process.platform==='win32'?'where.exe':'which',['git'],
  {encoding:'utf8',windowsHide:true}).split(/\r?\n/)[0];
module.exports.gitDir=path.dirname(exe);
module.exports.seed=async dir=>{
  // As in app-verification-fixture, keep native preview on the isolated headless shell.
  const chrome=path.dirname(path.dirname(require('playwright').chromium.executablePath()));
  const shell=path.basename(chrome).replace(/^chromium-/,'chromium_headless_shell-');
  const engine=path.join(shell,'chrome-headless-shell-win64');
  fs.cpSync(path.join(path.dirname(chrome),engine),path.join(dir,'ms-playwright',engine),{recursive:true});
  a.ok(fs.statSync(path.join(dir,'ms-playwright',engine,'chrome-headless-shell.exe')).isFile());
  // Same trust binding and structured-chat scope as native-project-candidate-{model,chat}.
  const env={...process.env,HOME:dir,USERPROFILE:dir};
  for(const k in env)if(/^GIT_/i.test(k))delete env[k];
  Object.assign(env,{GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',
    GIT_TERMINAL_PROMPT:'0',GIT_CEILING_DIRECTORIES:dir});
  const trustedFolders=[],data={};
  fs.mkdirSync(dir+'/data/structured-chat',{recursive:true});
  for(const width of [1280,390]){
    const repo=path.join(dir,'repo-'+width),cwd=path.join(repo,'web');
    fs.mkdirSync(cwd,{recursive:true});
    a.equal(fs.realpathSync.native(cwd),cwd);
    const git=(...args)=>execFileSync(exe,['-c','user.name=fixture','-c','user.email=test@example.invalid',
      '-c','commit.gpgSign=false','-c','core.hooksPath=.git/no-hooks',...args],
      {cwd:repo,env,windowsHide:true,encoding:'utf8'}).trim();
    git('init','-q','--template=');
    a.equal(path.resolve(git('rev-parse','--show-toplevel')),repo);
    fs.writeFileSync(cwd+'/index.html','<!doctype html><p>original</p>');
    git('add','web/index.html');git('commit','-qm','fixture');
    const id='chat-'+require('node:crypto').randomUUID();
    const chat={id,cwd,agent:'local',serverId:'fixture',account:'demo',revision:0,
      branch:{parentSessionId:'source'},messages:[],status:'idle',createdAt:Date.now(),updatedAt:Date.now()};
    const save=status=>fs.writeFileSync(dir+'/data/structured-chat/'+id+'.json',JSON.stringify({...chat,status}));
    save('idle');
    const st=fs.statSync(cwd,{bigint:true});
    trustedFolders.push({id:'trusted-'+width,binding:{path:cwd,source:cwd,identity:st.dev+':'+st.ino,
      key:process.platform==='win32'?cwd.toLowerCase():cwd}});
    data[width]={chat,git,repo,save,head:git('rev-parse','HEAD')};
  }
  fs.writeFileSync(dir+'/data/workspace-contexts.json',JSON.stringify({
    schemaVersion:1,trustedFolders,sessionFolders:{},trustRevision:1}),{flag:'wx'});
  return data;
};
