'use strict';
const a=require('node:assert/strict');
module.exports=async({id,sid,host,meta,api,scope,wait,log,show,view,prompt})=>{
  const idle=()=>meta({turnEndedAt:Date.now()+10,status:'idle'});
  await idle();
  const next=await api('send',{id,...scope,text:'next',submit:true,waitForReady:true,queueIfBusy:true});
  a.ok(next.ok&&!next.queued);
  await wait(()=>log().includes('next'));

  await meta({projectTask:{id:'fixture'}});
  await idle();
  show(prompt(5));
  await wait(async()=>(await view()).responseKind==='approval');
  a.ok(!(await view()).quickApprovalId);
  const term=(await host('info')).terms.find(t=>t.id===id);
  const body={
    target:{termId:id,sessionId:sid,cli:'codex',accountId:'default'},
    lastInputAt:term.lastInputAt,runId:require('node:crypto').randomUUID(),prompt:'scheduled'
  };
  await host('schedule-input',body,409);
  a.ok(!log().includes('scheduled'));
  show('ready\n›');
  await wait(async()=>(await host('buf?id='+id)).buf.includes('ready'));
  await host('schedule-input',body);
  await host('schedule-input',body);
  await wait(()=>log().includes('scheduled'));
  a.equal(log().split('scheduled').length,2);
  console.log('PASS next chat after approval and scheduled project input after selection clears');
};
