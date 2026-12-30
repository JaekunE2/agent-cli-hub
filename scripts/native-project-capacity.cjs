'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({h,key,q,id,sid,wait,board,post,work})=>{
  const projectId=q.id,taskId='a';
  const inputs=()=>fs.readFileSync(work+'/'+id+'.inputs','utf8');
  const other=await post('/start',{projectId,taskId:'c'});
  await wait(async()=>!!(await board()).tasks[2].lastSessionId);
  const body={projectId,taskId,termId:id,sessionId:sid,mode:'now',text:'pending-one',requestId:'d'.repeat(32)};
  const reply=(more={})=>post('/task-reply',{...body,...more});
  const phase=async()=>(await board()).tasks[0].timeline.at(-1).phase;
  a.equal((await reply()).state,'queued');
  a.equal(await phase(),'reply-queued');
  a.equal((await reply({mode:'cancel'})).state,'skipped');
  a.equal(await phase(),'awaiting-input');
  const requestId='e'.repeat(32),text='queued-for-release';
  a.equal((await reply({requestId,text})).state,'queued');
  await new Promise(r=>setTimeout(r,350));
  a.ok(!inputs().includes('pending-one')&&!inputs().includes(text));
  const r=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/meta',{method:'POST',
    headers:{'x-token':key},body:JSON.stringify({id:other.id,meta:{
      status:'idle',needsInput:false,turnActive:false,turnEndedAt:Date.now()+5}})});
  a.equal(r.status,200);
  const p=await board();
  await post('',{...p,tasks:p.tasks.map(t=>t.id==='c'?{...t,stage:'done'}:t)});
  await wait(()=>inputs().includes(text));
  a.equal(inputs().split(text).length,2);
  a.ok(!inputs().includes('pending-one'));
  a.deepEqual((await board()).termIds,[id,other.id]);
  const receipts=await (await h.api('projects/task-reply?'+new URLSearchParams({projectId,taskId}))).json();
  a.equal(receipts.receipts.find(r=>r.requestId===requestId).state,'accepted');
  console.log('PASS project waiting reply, capacity, cancellation and release without new sessions');
};
