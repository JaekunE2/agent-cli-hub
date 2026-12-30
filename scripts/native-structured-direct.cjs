'use strict';
const a=require('node:assert/strict');
module.exports=async({api,state,host,key,dir})=>{
  const sessionId=require('node:crypto').randomUUID(),termId=12;
  const ask=(b,status=200,extra={})=>api(b,status,{},extra,'transcript/sidechat');
  const calls=(b,q={})=>api(b,200,b?{}:{id:sessionId,termId,directMode:'delta',...q},{},'transcript/direct-calls');
  const config={sessionId,termId,agent:'codex',account:'default',callId:'dc-a',question:'What?'};
  await ask(config,403,{'x-real-ip':'192.0.2.1'});
  await ask({...config,caller:'ai'},403);
  await ask({...config,cooperation:true},403);
  await ask({...config,expectedStartedAt:1},403);
  a.equal((await ask(config)).reply,'synthetic CLI answer');
  await ask(config,409);
  const imported={sessionId,action:'import',entries:[{id:'dc-b',agent:'agy',status:'done',reply:'old',ts:1}]};
  await calls(imported);
  await calls(imported);
  const first=await calls(null);
  a.equal(first.directCalls.length,2);
  a.equal((await calls(null,{directRev:first.directRev})).directCalls,undefined);
  await calls({sessionId,callId:'dc-b'});
  await calls(imported);
  a.equal((await calls(null)).directCalls.length,1);
  const local={...config,agent:'local',account:'fixture',model:'demo',question:'hold',stream:true,transport:'socket',callId:'dc-c'};
  const {jobId,transport}=await ask(local,202);
  a.equal(transport,'socket');
  const wait=async(jobId,done)=>{
    for(let i=0;i<120;i++){
      const st=await api(null,200,{jobId},{},'transcript/sidechat/status');
      if(done(st))return st;
      await new Promise(r=>setTimeout(r,25));
    }
    a.fail('direct call did not update');
  };
  const st=await wait(jobId,v=>v.reply==='처음🚀');
  a.equal(st.status,'running');
  a.equal(state.calls.at(-1).tools,undefined);
  a.equal((await calls(null)).directCalls.at(-1).reply,'처음🚀');
  if(typeof WebSocket==='function')await require('./native-structured-socket-limit.cjs')({jobId,key,host,state});
  else state.release();
  a.equal((await wait(jobId,v=>v.status==='done')).reply,'처음🚀완료');
  const again=await ask({...local,callId:'dc-d'},202);
  await wait(again.jobId,v=>v.reply==='처음🚀');
  await api({jobId:again.jobId},200,{},{},'transcript/sidechat/cancel');
  a.equal((await wait(again.jobId,v=>v.status==='error')).cancelled,true);
  await require('./native-structured-direct-history.cjs')({api,ask,state,wait,dir});
  await require('./native-structured-claude.cjs').check({api,ask,config,wait});
  await require('./native-structured-app-check.cjs')({api,ask,config,wait});
};
