'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,api,create,key})=>{
  a.ok(path.basename(dir).startsWith('hub-structured-'));
  const root=path.join(dir,'vault-task');
  fs.mkdirSync(root);
  const post=(route,b,status=200)=>api(b,status,{},{},route);
  const cfg=path.join(dir,'.codex');
  fs.mkdirSync(cfg,{recursive:true});
  fs.writeFileSync(path.join(cfg,'AGENTS.md'),'personal\n<!-- hub-vault:begin -->\nshared\n<!-- hub-vault:end -->');
  await post('vault/dir',{vaultDir:root});
  await post('vault/harness',{action:'save-shared',shared:'shared',sync:false});
  await post('vault/mcp',{name:'missing',action:'save',url:'http://127.0.0.1:1/',targets:['codex'],enabled:false,sync:false});
  const skill=on=>post('vault/skill',{name:'guide',action:'save',content:'---\nname: guide\ndescription: fixture\n---\nguide\n',targets:['codex'],enabled:on,requiredMcps:['missing'],sync:false});
  await skill(true);
  const {project:p}=await post('projects',{name:'fixture',cwd:create.cwd,agent:'codex',termIds:[],maxConcurrent:1,
    model:'sample',effort:'medium',tasks:[{id:'a',stage:'planned',after:[],detail:'local only',title:'fixture',writePaths:[]}]});
  const body={projectId:p.id,taskId:'a'};
  a.match((await post('projects/start',body,409)).error,/MCP/);
  await skill(false);
  const fake=path.join(dir,'fake-bin');
  fs.writeFileSync(path.join(fake,'codex.cmd'),'@echo off\r\n"'+process.execPath+'" "%~dp0handoff.cjs"\r\n');
  const {id}=await post('projects/start',body);
  try{
    const check=()=>api(null,200,body,{},'projects/task-chat');
    const {vaultRuns}=await check();
    a.equal(vaultRuns.length,1);
    a.deepEqual(vaultRuns[0].applied,['shared']);
    a.deepEqual(vaultRuns[0].omitted,[{id:'skill:guide',reason:'disabled'}]);
    a.ok(!JSON.stringify(vaultRuns).includes(key));
    a.equal((await post('projects/start',body)).id,id);
    a.equal((await check()).vaultRuns.length,1);
  }finally{fs.writeFileSync(path.join(dir,id+'.end'),'')}
};
