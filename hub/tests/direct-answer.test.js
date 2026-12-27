'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const stream=require('../direct-codex-stream');
const options=out=>({hub:{codexLaunch:args=>({args})},cwd:'test',env:{},prompt:'질문',
  signal:new AbortController().signal,args:['-m','model','-c','model_reasoning_effort="high"'],write:t=>out.push(t)});

test('Codex streams scoped text before turn completion, never tool output',async()=>{
  const out=[];
  const answer=await stream(options(out),({args},event)=>{
    assert.deepEqual(args,['app-server']);
    return {close(){},notify(){},disconnected:new Promise(()=>{}),async request(method,p){
      if(method==='thread/start'){
        assert.deepEqual([p.ephemeral,p.sandbox,p.model],[true,'read-only','model']);
        return {thread:{id:'a'}};
      }
      if(method!=='turn/start')return;
      assert.equal(p.effort,'high');
      const send=(method,params)=>event({method,params:{threadId:'a',...params}});
      await send('item/agentMessage/delta',{threadId:'b',delta:'wrong'});
      await send('item/commandExecution/outputDelta',{delta:'tool'});
      await send('item/agentMessage/delta',{delta:'앞'});
      assert.deepEqual(out,['앞']);
      await send('item/agentMessage/delta',{delta:'뒤'});
      await send('turn/completed',{turn:{id:'turn',status:'completed'}});
      return {turn:{id:'turn'}};
    }};
  });
  assert.equal(answer,'앞뒤');
});

test('never reruns a submitted turn after lost acknowledgement',async()=>{
  let sends=0;
  const conn=(_,event)=>({close(){},notify(){},async request(m){
    if(m==='thread/start')return {thread:{id:'a'}};
    if(m==='turn/start'){sends++;throw Error('lost');}
  }});
  await assert.rejects(stream(options([]),conn),/lost/);
  assert.equal(sends,1);
  assert.equal(await stream(options([]),()=>({...conn(),request:async()=>{throw Error()}})),null);
});

test('AGY streamed text excludes tool events without SMART',()=>{
  const out=[];
  const job=require('../chat-progress-direct').directProgress({},{agent:'agy'},t=>out.push(t));
  for(const step_type of ['tool','agent_response']){
    const event={event:'step_update',step_update:{step_type,text_delta:'내용'}};
    for(const c of JSON.stringify(event)+'\n')job.agy(c);
  }
  assert.deepEqual(out,['내용']);
  job.agy('{"event":"result","result":{"response":"완성"}}');
  assert.equal(job.finish(''),'완성');
});
