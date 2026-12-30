'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async fixture=>{
  const {cwd,host,key}=fixture;
  const {id,dir,head,file,git}=await require('./native-git-sample.cjs')(fixture);
  const config=cwd+'/config.json';
  const base=fs.existsSync(config)?JSON.parse(fs.readFileSync(config)):{};
  const versions=path.join(cwd,'versions');
  fs.writeFileSync(config,JSON.stringify({...base,versionStorageDir:versions}));
  const db=cwd+'/data/projects.json',raw=JSON.parse(fs.readFileSync(db));
  raw.projects.find(p=>p.id===id).tasks=[{id:'t',title:'one',stage:'planned',writePaths:['folder']}];
  const user={role:'user',ts:'now',text:'one'};
  raw.links??={};
  raw.links[id]={subChats:{t:[{id:'s',title:'prior',cwd:dir,sessionId:'',messages:[user]}]}};
  fs.writeFileSync(db,JSON.stringify(raw));
  const send=async(body,status=200,extra={})=>{
    const r=await host.api('projects/task-chat',{method:'POST',headers:{'x-token':key,
      'content-type':'application/json',...extra},body:JSON.stringify({projectId:id,taskId:'t',chatId:'s',...body})});
    const v=await r.json();a.equal(r.status,status,v.error);return v;
  };
  const branchFrom={index:0,ts:'now',isolated:true};
  await send({branchFrom},403,{'x-real-ip':'192.0.2.1'});
  await send({branchFrom:{...branchFrom,ts:'old'}},409);
  a(!fs.existsSync(versions));
  const trees=git('worktree','list','--porcelain');
  const state=git('status','--porcelain');
  const result=await send({branchFrom});
  a(result.workspaceApproval&&result.isolatedBranches&&result.managedWorkspaces);
  const {chat}=result;
  a.equal(chat.isolation.kind,'copy');
  a.equal(path.dirname(path.dirname(chat.cwd)),path.join(versions,'subchats',id));
  a.equal(fs.readFileSync(path.join(chat.cwd,file),'utf8'),'old\n');
  for(const name of ['.git','.env','new.txt'])a(!fs.existsSync(path.join(chat.cwd,name)));
  await require('./native-project-workspace-guards.cjs')({chat,send,branchFrom});
  a.equal(git('rev-parse','HEAD'),head);
  a.equal(git('worktree','list','--porcelain'),trees);
  a.equal(git('status','--porcelain'),state);
  console.log('isolated chat action, active/shared workspace protection and source integrity passed');
};
