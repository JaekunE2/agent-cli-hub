'use strict';
const a=require('node:assert/strict');
module.exports=shared=>require('./native-structured-review-fixture.cjs')(shared,async ctx=>{
  const {api}=shared;
  const {termId,expectedStartedAt,sessionId,history,received,queue,until}=ctx;
  const cfg=()=>api(null,200,{},{} ,'delegation/state');
  await api({mode:'auto',allowedAgents:['codex','claude','agy'],maxCallsPerSession:8,maxCallsPerDay:100},200,{},{} ,'delegation/config');
  const body={id:termId,text:'Claude fixture final-only acp fixture password=sensitive-value',
    deliveryId:'auto-cooperation-fixture',submit:true,cooperate:'parallel',queueIfBusy:true,
    expectedStartedAt,...(sessionId&&{expectedSessionId:sessionId})};
  for(const extra of [{'x-hub-relay-role':'full'},{'cf-connecting-ip':'192.0.2.1'},{'x-real-ip':'192.0.2.1'}]){
    await api(body,403,{},extra,'term/send');
  }
  const primary=await api(body,200,{},{} ,'term/send');
  a.equal(primary.coopNote,undefined);
  const results=await until(async()=>{
    const list=(await history()).filter(r=>r.cooperation&&r.mainReview==='queued');
    return list.length===2&&list;
  },'two automatic opinions');
  a.deepEqual(results.map(r=>r.agent).sort(),['agy','claude']);
  a.equal(results[0].compareId,results[1].compareId);
  a.doesNotMatch(JSON.stringify(results),/sensitive-value/);
  const opinion=(await queue()).items[0]?.text||received()[1];
  a.match(opinion,/첫 답확인/);
  a.match(opinion,/final only/);
  a.doesNotMatch(opinion,/sensitive-value/);
  const before=await cfg();
  a.equal(before.approvals.length,0);
  // Untrusted API fields cannot turn a machine-initiated call into a composer request.
  const pending=api({caller:'ai',agent:'claude',question:'Claude fixture',expectedStartedAt,
    termId,sessionId,callId:'dc-spoofing',cooperate:'auto',mode:'auto'},403,{},{} ,'transcript/sidechat').catch(e=>e);
  const approval=await until(async()=> (await cfg()).approvals[0],'manual authorization');
  await api({id:approval.id,approved:false},200,{},{} ,'delegation/approve');
  const denied=await pending;
  if(denied instanceof Error)throw denied;
  a.equal((await cfg()).dailyCount,before.dailyCount);
});
