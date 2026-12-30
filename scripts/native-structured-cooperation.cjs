'use strict';
const a=require('node:assert/strict');
module.exports=shared=>require('./native-structured-review-fixture.cjs')(shared,async ctx=>{
  const {api}=shared;
  const {termId,expectedStartedAt,sessionId,history,received,queue,until}=ctx;
  const delegated=(route,b)=>api(b,200,{},{} ,'delegation/'+route);
  await delegated('config',{mode:'confirm',allowedAgents:['codex','claude'],maxCallsPerSession:8,maxCallsPerDay:100});
  const send=(b,status=200)=>api(b,status,{},{} ,'term/send');
  const message={id:termId,text:'Claude fixture final-only secret=hide-this-value',expectedStartedAt,
    deliveryId:'cooperate-receipt-fixture',submit:true,cooperate:'auto',queueIfBusy:true,
    ...(sessionId&&{expectedSessionId:sessionId})};
  await send({...message,deliveryId:'invalid-cooperate1',immediate:true},409);
  await send({...message,deliveryId:'invalid-cooperate2',cooperate:'gflow'},409);
  await send({...message,deliveryId:'invalid-cooperate3',expectedStartedAt:expectedStartedAt+1},409);
  a.equal((await send(message)).ok,true);
  const approval=await until(async()=> (await delegated('state',null)).approvals[0],'review approval');
  a.equal(approval.agent,'claude');
  a.doesNotMatch(approval.question,/hide-this-value/);
  await until(()=>received().length===1,'primary CLI received input');
  await delegated('approve',{id:approval.id,approved:true});
  const result=await until(async()=> (await history()).find(r=>r.cooperation&&r.mainReview==='queued'),'review return');
  a.equal(result.agent,'claude');
  a.equal(result.reply,'final only');
  a.equal((await send(message)).ok,true);
  const pending=(await queue()).items;
  a.match(pending[0]?.text||received()[1],/final only/);
  a.doesNotMatch(pending[0]?.text||received()[1],/hide-this-value/);
  a.equal((await history()).filter(r=>r.cooperation).length,1);
  a.equal((await delegated('state',null)).approvals.length,0);
});
