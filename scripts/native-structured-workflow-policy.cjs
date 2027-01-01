'use strict';
const a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
module.exports=async({base,ask,set,get,api,daily})=>{
  const request=()=>({...base,question:'test secret=fixture-private-value',workflowId:randomUUID(),issuedAt:Date.now()});
  await set('off');
  await ask(request(),403);
  await set('confirm');
  const wait=async()=>{
    for(let i=0;i<80;i++){
      const row=(await get()).approvals.find(r=>r.fromLabel==='AI Relay');
      if(row)return row;
      await new Promise(r=>setTimeout(r,30));
    }
    a.fail('workflow approval missing');
  };
  for(const [approved,change,status] of [[false,false,403],[true,true,409],[true,false,200]]){
    const promise=ask(request(),status).catch(e=>e);
    const row=await wait();
    a.equal(row.agent,'codex');
    a.ok(row.expiresAt>Date.now()&&row.expiresAt-row.createdAt===180000);
    a.deepEqual(await wait(),row);
    await api({id:row.id,approved:true,agent:'other'},400,{},{},'delegation/approve');
    a.doesNotMatch(row.question,/fixture-private-value/);
    if(change)await set('off');
    await api({id:row.id,approved},200,{},{} ,'delegation/approve');
    await api({id:row.id,approved},404,{},{},'delegation/approve');
    const response=await promise;
    if(response instanceof Error)throw response;
    if(status===200)a.equal(response.reply,'synthetic CLI answer');
    if(change)await set('confirm');
  }
  const final=await get();
  a.equal(final.dailyCount,daily);
  a.equal(final.approvals.length,0);
  a.equal(final.config.mode,'off');
  a.equal(final.config.relay.mode,'confirm');
};
