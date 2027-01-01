'use strict';
const a=require('node:assert/strict');
module.exports=async({api,state,id})=>{
  const send=(route,b,status=200,h={})=>api(b,status,{},h,'delegation/'+route);
  const after=(b,...args)=>send('after',b,...args);
  const pair={model:'demo',serverId:'fixture'};
  await send('config',{allowedAgents:['codex'],afterApi:[pair,pair,{...pair,model:'gpt-oss'}]});
  const get=()=>send('state',null);
  const wait=async(key,status)=>{
    for(let i=0;i<120;i++){
      const st=(await get()).pipelines.find(p=>p.id===key);
      if(st?.status===status)return st;
      if(st?.status==='error')a.fail('Review pipeline reported error');
      await new Promise(r=>setTimeout(r,40));
    }
    a.fail('Review pipeline did not reach '+status);
  };
  const input={sessionId:id,agents:['codex','codex'],includeApi:true,question:'review secret=hide-this-secret'};
  const n=state.calls.length;
  a.equal((await get()).executionAvailable,true);
  await after(input,403,{'x-real-ip':'192.0.2.1'});
  await after(input,403,{'x-hub-relay-role':'owner'});
  await after({...input,caller:'ai'},403);
  await after({...input,depth:1},403);
  await after({...input,agents:['agy']},403);
  await after({...input,termId:'987654',expectedStartedAt:1},409);
  a.equal(state.calls.length,n);
  const {pipeline}=await after(input);
  a.equal(pipeline.status,'waiting-turn');
  const done=await wait(pipeline.id,'done');
  a.ok(done.historySaved);
  a.match(done.reply,/synthetic CLI answer/);
  a.match(done.reply,/API test \/ demo/);
  a.equal(state.calls.length,n+2);
  for(const body of state.calls.slice(n)){
    a.equal(body.tools,undefined);
    a.match(body.messages.at(-1).content,/record 29/);
    a.doesNotMatch(JSON.stringify(body),/hide-this-secret/);
  }
  const history=await api(null,200,{id},{},'transcript/direct-calls');
  a.equal(history.directCalls.filter(r=>r.cooperation).length,3);
  await send('pipeline/cancel',{id:pipeline.id},409);
  const mixed=await after({...input,question:'mixed-review-fixture'});
  a.equal(mixed.pipeline.children.length,3);
  const merged=await wait(mixed.pipeline.id,'partial');
  a.deepEqual(merged.counts,{done:2,failed:1});
  a.equal(new Set(merged.children.map(c=>c.id)).size,3);
  a.ok(merged.children.every(c=>c.parentId===mixed.pipeline.id));
  a.ok(merged.children.find(c=>c.status==='error').error);
  const saved=await api(null,200,{id},{},'transcript/direct-calls');
  a.equal(saved.directCalls.filter(c=>merged.children.some(r=>r.id===c.id)).length,3);
  const hold={...input,apiOnly:true,question:'stop-fixture'};
  const pending=(await after(hold)).pipeline;
  await wait(pending.id,'running');
  await after(hold,409);
  await send('pipeline/cancel',{id:pending.id});
  await send('pipeline/cancel',{id:pending.id});
  const stopped=await wait(pending.id,'cancelled');
  a.equal(stopped.reply,'');
  a.ok(stopped.children.every(c=>c.status==='cancelled'));
};
