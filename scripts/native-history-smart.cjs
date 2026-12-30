'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
module.exports=async(h,key,{cli,id})=>{
  const get=async()=> (await h.api('chat-progress?sessionId='+id(1))).json();
  const set=async(enabled,n=1)=>h.api('chat-progress',{method:'POST',
    headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify({sessionId:id(n),enabled})});
  assert.equal((await get()).enabled,false);
  assert.equal((await set(true,2)).status,409);
  assert.equal((await set(true,3)).status,409);
  assert.equal((await set(true)).status,200);
  let now=Date.now()-180000;
  const emit=(payload,ms=0,type='event_msg')=>fs.appendFileSync(cli,
    JSON.stringify({timestamp:new Date(now+=ms).toISOString(),type,payload})+'\n');
  const state=status=>emit({type:'thread_goal_updated',goal:{status,objective:'hidden-objective'}});
  const turn=turn_id=>{
    emit({type:'task_started',turn_id});
    for(let i=0;i<2;i++)emit({type:'message',role:'user',content:[{type:'input_text',
      text:'<codex_internal_context source="goal">hidden-objective</codex_internal_context>'}]},0,'response_item');
    emit({type:'function_call',name:'check',arguments:'hidden-args'},30000,'response_item');
  };
  state('active');
  turn('first');
  emit({type:'task_complete',turn_id:'first'},30000);
  turn('next');
  const snap=await get(),row=snap.recent[0];
  assert.equal(snap.currentId,row.requestId);
  assert.equal(row.iteration,2);
  assert.deepEqual(row.roundTimes,[60000]);
  assert.equal(row.tools,1);
  assert(!JSON.stringify(snap).includes('hidden-'));
  assert.deepEqual(await get(),snap);
  emit({type:'function_call',name:'update_plan',arguments:JSON.stringify({plan:[
    {status:'completed'},{status:'pending'}]})},1000,'response_item');
  assert.equal((await get()).recent[0].steps.done,1);
  state('paused');
  assert.equal((await get()).recent[0].reason,'paused');
  state('active');
  turn('third');
  state('complete');
  const end=(await get()).recent[0];
  assert.equal(end.status,'done');
  assert.equal(end.iteration,3);
  assert.equal((await set(false)).status,200);
  assert.deepEqual((await get()).recent,[]);
  console.log('PASS SMART native goal rounds, duplicate events, plan, pause, resume, completion');
};
