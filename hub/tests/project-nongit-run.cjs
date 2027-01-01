'use strict';
const fs=require('node:fs');
module.exports=async ctx=>{
  const {dir,work,a,h,key,p,origin,wait,use}=ctx;
  const file='첫 작업 [1].txt';
  fs.writeFileSync(work+'/'+file,'initial content!\n');
  fs.writeFileSync(work+'/old.txt','renamed');
  fs.writeFileSync(work+'/same.txt','fixed');
  const headers={'x-token':key,'content-type':'application/json'};
  const post=async(route,b)=>{
    const r=await h.api('projects'+route,{method:'POST',headers,body:JSON.stringify(b)});
    const v=await r.json();a.equal(r.status,200,v.error||route);return v;
  };
  const tasks=[{id:'card',title:'Non-Git',stage:'planned',after:[],writePaths:[file,'old.txt','new.txt']}];
  const {project:{id}}=await post('',{cwd:work,name:'Non-Git',agent:'codex',termIds:[],tasks});
  const board=async()=>(await(await h.api('projects?board='+id)).json()).projects.find(v=>v.id===id);
  const url=origin+'/?t='+key+'#projects:'+id+':board';
  const show=()=>p.url()===url?p.reload():p.goto(url);
  const open=()=>use(p.locator('[data-task=card] .pj-title'));
  const {id:term}=await post('/start',{projectId:id,taskId:'card'});
  const idle=async step=>{
    await wait(()=>fs.existsSync(dir+'/step'+step));
    const sid=fs.readFileSync(dir+'/step'+step,'utf8');
    await wait(async()=>(await board()).tasks[0].lastSessionId===sid);
    const r=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/meta',{method:'POST',headers,
      body:JSON.stringify({id:term,meta:{turnEndedAt:Date.now()+2,turnActive:false,status:'idle',needsInput:false}})});
    a.equal(r.status,200);
  };
  await idle(1);
  await wait(async()=>(await board()).tasks[0].reviewStatus==='awaiting-input');
  const run=(await board()).tasks[0].lastRun.fileRunId;
  a.match(run,/^[a-f0-9-]{36}$/);
  await show();await open();
  const next={...ctx,id,board,show,open,run,file};
  await require('./project-nongit-reply.cjs')({...next,idle});
  fs.renameSync(work+'/old.txt',work+'/new.txt');
  await show();await open();
  await use(p.locator('[data-drw-stage=done]'));
  await wait(async()=>(await board()).fileRuns[0].finishedAt);
  fs.writeFileSync(work+'/'+file,'unsaved later work');
  await show();await open();
  await require('./project-nongit-compare.cjs')(next);
  await require('./project-nongit-restore.cjs')(next);
};
