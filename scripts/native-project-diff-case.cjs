'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,cwd,repo,key,wait,host})=>{
  const idx=fs.readFileSync(repo+'/.git/index');
  const headers={'x-token':key,'content-type':'application/json'};
  const post=async(k,b)=>{
    const r=await host.api('projects'+k,{method:'POST',headers,body:JSON.stringify(b)});
    const v=await r.json();a.ok(r.ok,k+' '+r.status+' '+(v.code||''));return v;
  };
  const taskId='task';
  const {project}=await post('',{name:'bound diff',cwd,agent:'codex',termIds:[],
    tasks:[{id:taskId,title:'reply test',stage:'planned',after:[],detail:'fixture',writePaths:['첫 작업 [1].txt']}]});
  const projectId=project.id;
  const {id}=await post('/start',{projectId,taskId});
  const meta=async()=>{
    const r=await fetch('http://127.0.0.1:'+host.id.ptyPort+'/meta',{method:'POST',headers,body:JSON.stringify({
      id,meta:{status:'idle',needsInput:false,turnActive:false,turnEndedAt:Date.now()+2}})});
    a.ok(r.ok);
  };
  const board=async()=>(await (await host.api('projects?board='+projectId)).json()).projects[0].tasks[0];
  const read=async v=>(await host.api('projects/task-reply?'+new URLSearchParams({projectId,taskId,...v}))).json();
  await wait(async()=>{
    if(fs.existsSync(dir+'/step1'))return true;
    const term=(await (await host.api('overview')).json()).terms.find(t=>t.id===id);
    if(term?.exited!=null)throw Error('Fixture CLI exit '+term.exited);
  });
  const sessionId=fs.readFileSync(dir+'/step1','utf8');
  await wait(async()=>(await board()).lastSessionId===sessionId);
  await meta();
  await wait(async()=>(await board()).reviewStatus==='awaiting-input');
  a.equal((await read()).trackChanges,true);
  const requestId='f'.repeat(32),scope={requestId,termId:id,sessionId};
  a.equal((await post('/task-reply',{projectId,taskId,...scope,mode:'now',text:'apply requested edit'})).state,'accepted');
  await wait(()=>fs.existsSync(dir+'/step2'));
  await meta();
  await wait(async()=>(await board()).stage==='review');
  const pair=await read(scope);
  a.equal(pair.state,'available');
  a.deepEqual(pair.files,['첫 작업 [1].txt']);
  a.ok(pair.diff.includes('+changed by reply')&&!pair.diff.includes('outside')&&!pair.diff.includes('do not include'));
  a.equal((await read()).answers.at(-1).requestId,requestId);
  a.equal((await read({...scope,sessionId:'wrong'})).state,'unavailable');
  a.deepEqual(fs.readFileSync(repo+'/.git/index'),idx);
  console.log('PASS reply diff ownership, transcript match, Git scope, private files and unchanged index');
};
