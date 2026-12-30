'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const view=fs.readFileSync(require.resolve('../hub/public/chat-progress-view.js'),'utf8');
const {progressWindow,smartReading,progressDisplayStatus}=require('node:vm').runInNewContext(view+'\n({progressWindow,smartReading,progressDisplayStatus})',{window:{}});
module.exports=async(h,key,cli,sessionId)=>{
  const set=enabled=>h.api('chat-progress',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({sessionId,enabled})});
  const load=async()=> (await (await h.api('chat-progress?sessionId='+sessionId)).json()).recent[0];
  let t=Date.now();
  const send=(payload,type='event_msg',at=t)=>fs.appendFileSync(cli,JSON.stringify({type,payload,timestamp:new Date(at).toISOString()})+'\n');
  const start=turn_id=>{
    send({type:'task_started',turn_id});
    send({type:'message',role:'user',content:[{type:'input_image'},{type:'input_text',text:'<codex_internal_context source="goal">'}]},'response_item');
  };
  await set(true);
  send({type:'thread_goal_updated',goal:{status:'active'}});
  for(let i=1;i<=9;i++){
    start('run'+i);
    if(i<9){t+=60000;send({type:'task_complete',turn_id:'run'+i})}
  }
  t+=30000;
  send({type:'function_call',call_id:'one'},'response_item');
  const row=await load();
  assert.equal(row.iteration,9);
  assert.deepEqual(row.roundTimes,Array(7).fill(60000));
  assert.equal(smartReading(row,'running',progressWindow(row,'running')).number,33);
  t+=1000;
  start('run2');
  send({type:'task_started',turn_id:'old'},'event_msg',t-60000);
  send({type:'turn_complete',turn_id:'run2'});
  send({type:'function_call',call_id:'one'},'response_item');
  assert.deepEqual(await load(),row);
  for(const status of ['pending','pending','invalid']){
    send({type:'function_call',name:'mcp__update_plan',arguments:JSON.stringify({plan:[{status:'completed'},{status}]})},'response_item');
  }
  const next=await load();
  assert.equal(next.tools,4);
  assert.equal(next.history.length,1);
  assert.equal(next.history[0].message,'계획 1/2 완료');
  assert.equal(smartReading(next,'running').number,50);
  send({type:'error',will_retry:true});
  assert.equal((await load()).status,'running');
  send({type:'turn_aborted',turn_id:'run9'});
  assert.equal((await load()).status,'stopped');
  await require('./check-native-smart-reports.cjs')(send,load);
  t+=1000;
  start('next-round');
  const round=await load();
  assert.equal(round.iteration,10);
  const tag='c'.repeat(24);
  const say=(role,text)=>send({type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]},'response_item');
  say('user','추가 확인 [Hub SMART '+tag+']');
  send({type:'function_call',call_id:'two'},'response_item',t+=30000);
  const joined=await load();
  assert.equal(joined.iteration,10);
  assert.equal(joined.requestId,tag);
  assert.equal(smartReading(joined,'running',progressWindow(joined,'running')).number,33);
  say('assistant','[[HUB_PROGRESS|'+tag+'|62|[Test] 확인]]');
  const steer=await load();
  assert.equal(smartReading(steer,'running').label,'10회차 · AI 추정 62%');
  start('next-round');
  assert.deepEqual(await load(),steer);
  say('assistant','[[HUB_PROGRESS|'+tag+'|?|[Test] 추가 검사]]');
  assert.equal(smartReading(await load(),'running').number,62);
  send({type:'task_complete',turn_id:'next-round'});
  const held=await load();
  assert.equal(progressDisplayStatus(held),'continuing');
  assert.equal(smartReading(held,'continuing').number,62);
  send({type:'thread_goal_updated',goal:{status:'paused'}});
  assert.equal(progressDisplayStatus(await load()),'paused');
  send({type:'thread_goal_updated',goal:{status:'active'}});
  start('last-round');
  const last=await load();
  assert.equal(last.iteration,11);
  assert.equal(smartReading(last,'running').number,0);
  console.log('PASS same-turn SMART steering keeps Goal counter, timing reference and explicit progress');
  await set(false);
  console.log('PASS Goal replay, call deduplication, recent timings and visible plan progress');
};
