'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({host,key,cwd})=>{
  const {cli,id}=require('./native-history-data.cjs')(cwd,true),sessionId=id(1);
  const tag='a1'.repeat(12);
  const now=Date.now();
  const send=(payload,age,type='event_msg')=>fs.appendFileSync(cli,JSON.stringify({
    type,payload,timestamp:new Date(now-age).toISOString()})+'\n');
  const say=(role,text,age)=>send({type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]},age,'response_item');
  const round=(turn_id,age)=>{
    send({type:'task_started',turn_id},age);
    say('user','<codex_internal_context source="goal">',age);
  };
  const res=await host.api('chat-progress',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({sessionId,enabled:true})});
  a.equal((await res.json()).enabled,true);
  send({type:'thread_goal_updated',goal:{status:'active'}},60000);
  round('first',59000);
  send({type:'task_complete',turn_id:'first'},30000);
  round('second',29000);
  say('user','진행 확인 [Hub SMART '+tag+']',23000);
  send({type:'function_call',name:'check',call_id:'tool-1'},22000,'response_item');
  say('assistant','[[HUB_PROGRESS|'+tag+'|62|[Test] 결과 확인]]',15000);
  round('second',12000);
  const data=await (await host.api('chat-progress?sessionId='+sessionId)).json();
  a.equal(data.recent[0].iteration,2);
  return sessionId;
};
