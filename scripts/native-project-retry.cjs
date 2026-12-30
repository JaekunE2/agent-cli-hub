'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,post,h,q,id,sid,file,wait,board})=>{
  a.match(path.basename(dir),/^native-launch-/);
  const db=path.join(dir,'data/projects.json');
  const read=()=>JSON.parse(fs.readFileSync(db,'utf8'));
  await post('/lifecycle',{id:q.id,revision:q.revision,action:'pause'});
  // Reopen a queued retry written by the former JS project reviewer.
  const data=read(),p=data.projects.find(p=>p.id===q.id);
  a.equal(p.tasks[0].termId,id);
  p.autopilot=true;
  Object.assign(p.tasks[0],{stage:'review',reviewStatus:'retry-queued',reviewNote:'fixture retry note',
    retryCount:1,reviewPaused:false});
  p.tasks[0].lastRun.endedAt=Date.now();
  fs.writeFileSync(db,JSON.stringify(data));
  a.equal((await board()).tasks[0].reviewStatus,'retry-queued');
  await post('/lifecycle',{id:q.id,revision:p.revision,action:'resume'});
  await wait(()=>{
    const t=read().projects[0].tasks[0];
    return t.retryCount===2&&!t.lastRun.retryRequest;
  });
  const latest=await board();
  a.deepEqual(latest.termIds,[id]);
  a.equal(latest.tasks[0].reviewStatus,'rejected');
  a.equal(latest.tasks[0].lastSessionId,sid);
  a.equal(latest.tasks[2].stage,'planned');
  const reply=async()=> (await h.api('projects/task-reply?projectId='+q.id+'&taskId=a')).json();
  const r=await reply();
  a.equal(r.receipts.length,1);
  a.equal(r.receipts[0].state,'queued');
  a.match(r.receipts[0].preview,/fixture retry note/);
  await Promise.all([board(),board(),board()]);
  a.equal((await reply()).receipts.length,1);
  a.equal(fs.readFileSync(file+'.inputs','utf8').trim().split('\n').length,1);
  console.log('PASS project review retry queued once on resume, no duplicate CLI or task');
};
