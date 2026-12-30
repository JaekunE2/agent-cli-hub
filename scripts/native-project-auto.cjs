'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,work,h,key,card,post,wait,overview})=>{
  const tasks=[card('first',{writePaths:['src']}),card('overlap',{writePaths:['Src/lib']}),
    card('after',{after:['first'],writePaths:['other']}),card('manual',{autoExclude:true,writePaths:[]})];
  fs.writeFileSync(work+'/before.txt','old');
  fs.writeFileSync(work+'/.env','mock-hidden');
  const {project}=await post('',{name:'auto',agent:'codex',maxConcurrent:2,autopilot:true,
    cwd:work,termIds:[],tasks});
  const board=async()=>(await (await h.api('projects?board='+project.id)).json()).projects.find(p=>p.id===project.id);
  await wait(async()=>(await board()).sessionIds.length===1);
  const p=await board();
  a.deepEqual(p.tasks.map(v=>v.stage),['doing','planned','planned','planned']);
  a.equal(p.tasks[1].dispatchWait.type,'owner');
  a.equal(p.tasks[1].dispatchWait.taskId,'first');
  a.equal(p.tasks[3].dispatchWait,undefined);
  if(process.argv.includes('--conflict-check'))await require('./native-project-conflict.cjs')({h,post,work,card,wait});
  const run=p.tasks[0].lastRun.fileRunId;
  const snapshot=work+'/../versions/snapshots/'+p.id+'/'+run;
  a.equal(fs.readFileSync(snapshot+'/start/before.txt','utf8'),'old');
  a.equal(fs.existsSync(snapshot+'/start/.env'),false);
  fs.writeFileSync(work+'/before.txt','new');
  const id=p.tasks[0].termId;
  const idle=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/meta',{method:'POST',
    headers:{'x-token':key},body:JSON.stringify({id,meta:{turnEndedAt:Date.now()+1,status:'idle'}})});
  a.equal(idle.status,200);
  await post('',{...p,tasks:p.tasks.map((t,i)=>i===0?{...t,stage:'done'}:t)});
  await wait(async()=>(await board()).sessionIds.length===3).catch(async error=>{
    const boardState=await board();
    throw Error(error.message+' '+JSON.stringify(boardState.tasks.map(t=>
      [t.id,t.stage,t.dispatchWait?.type,t.launchBlock?.message,Boolean(t.nativeLaunch),t.termId])));
  });
  const q=await board();
  a.deepEqual(q.tasks.map(v=>v.stage),['done','doing','doing','planned']);
  a.ok(q.fileRuns.find(r=>r.id===run).finishedAt>0);
  a.equal(fs.readFileSync(snapshot+'/finish/before.txt','utf8'),'new');
  const result=await (await h.api('projects/task-result?projectId='+p.id+'&taskId=first&changes=1')).json();
  a.equal(result.source,'snapshot');
  a.ok(result.files.some(r=>r.path==='before.txt'&&r.status==='M'));
  a.ok(!result.files.some(r=>r.path==='.env'));
  await Promise.all([board(),board(),board()]);
  const terms=(await overview()).terms.filter(t=>t.projectTask?.projectId===q.id);
  a.equal(terms.length,3);
  for(const t of terms){
    const entries=fs.readFileSync(work+'/'+t.id+'.inputs','utf8').trim().split('\n');
    a.equal(entries.length,1);
    a.ok(require('./native-project-unwrap.cjs')(dir,JSON.parse(entries[0])).includes('card '+t.projectTask.taskId));
  }
  console.log('Auto dispatch OK: dependency, scope, exclusion, one launch per eligible task');
};
