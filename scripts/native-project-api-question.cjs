'use strict';
const a=require('node:assert/strict');
module.exports=async({start,wait,h,board,state,key})=>{
  const {id}=await start('clarify');
  await wait(async()=>(await board()).tasks[3].reviewStatus==='awaiting-input');
  const post=async(body,status)=>{
    const r=await h.api('structured-chat',{method:'POST',headers:{'x-token':key,
      'content-type':'application/json'},body:JSON.stringify({id,action:'send',...body})});
    const v=await r.json();a.equal(r.status,status,v.error||r.status);
  };
  await post({revision:2,text:'summary please',deliveryId:'project-answer-001'},202);
  await wait(async()=>(await board()).tasks[3].stage==='review');
  a.equal((await board()).tasks[3].lastRun.apiChatId,id);
  const phases=(await board()).tasks[3].timeline.map(r=>r.phase);
  a.ok(phases.includes('awaiting-input'));
  a.deepEqual(phases.slice(-2),['received','review-queued']);
  a.equal(state.calls.length,5);
  a.equal(state.calls[4].model,'demo');
  a.ok(!state.calls[4].tools?.length);
  console.log('PASS project/API clarification uses the same chat and retains the selected model');
};
