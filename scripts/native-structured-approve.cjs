'use strict';
const a=require('node:assert/strict');
module.exports=async(api,term)=>{
  const send=(route,b,status=200,h={})=>api(b,status,{},h,'delegation/'+route);
  const state=()=>send('state',null);
  const req={caller:'ai',termId:String(term.id),sessionId:term.sessionId||'',expectedStartedAt:term.startedAt,
    agent:'codex',question:'review password=fixture-value',callId:'dc-coop-synthetic'};
  const ask=(b,status=200)=>api(b,status,{},{} ,'transcript/sidechat');
  await send('config',{mode:'confirm',allowedAgents:['codex'],maxCallsPerSession:1});
  await ask({...req,depth:1},403);
  await ask({...req,agent:'agy'},403);
  await ask({...req,expectedStartedAt:term.startedAt+1},409);
  const run=async approved=>{
    const response=ask(req,approved?200:403).catch(e=>e);
    for(let i=0;i<80;i++){
      const approvals=(await state()).approvals;
      if(approvals.length){
        a.equal(approvals.length,1);
        const item=approvals[0];
        a.equal(item.fromTermId,req.termId);
        a.doesNotMatch(item.question,/fixture-value/);
        const choice={id:item.id,approved};
        await send('approve',choice,403,{'x-real-ip':'192.0.2.1'});
        await send('approve',choice);
        await send('approve',choice,404);
        const r=await response;
        if(r instanceof Error)throw r;
        return r;
      }
      await new Promise(r=>setTimeout(r,25));
    }
    throw Error('Missing review approval');
  };
  await run(false);
  a.equal((await state()).dailyCount,0);
  const result=await run(true);
  a.equal(result.reply,'synthetic CLI answer');
  a.equal(result.cooperation,true);
  await ask({...req,callId:'dc-coop-another'},429);
  const end=await state();
  a.equal(end.dailyCount,1);
  a.deepEqual(end.approvals,[]);
};
