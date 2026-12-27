'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const create=require('../attention-seen');

test('read notifications persist across restarts and retries without hiding new events',t=>{
  const baseDir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'alert-test-'));
  t.after(()=>fs.rmSync(baseDir,{force:true,recursive:true}));
  const events=[];
  const hub={baseDir,publishEvent:(type,payload)=>events.push({type,payload})};
  const store=create(hub);
  const issue={kind:'schedules',id:'schedule',event:'A',reason:'retry 1'};
  const task={kind:'projects',id:'project',task:'one',version:1};
  const question={kind:'structured',id:'chat',event:'question'};
  const ids=[issue,task].map(item=>store.identify(item).ackId);
  assert.equal(store.identify(question).ackId,undefined);
  for(const bad of [[],null,[ids[0],'bad'],Array(61).fill(ids[0])])assert.equal(store.acknowledge(bad),false);
  assert.equal(store.acknowledge(ids),true);
  assert.equal(store.acknowledge(ids),true);
  assert.deepEqual(events,[{type:'attention-seen',payload:{ids}}]);
  const restarted=create(hub);
  const rows=[{...issue,reason:'retry 2'},task,question,{...issue,event:'B'},{...task,version:2}].map(restarted.identify);
  assert.deepEqual(restarted.unread(rows),rows.slice(2));
});
test('acknowledging old items frees slots for other pending notifications',()=>{
  const store=create({});
  const alerts=Array.from({length:61},(_,i)=>store.identify({kind:'recent',id:'x',event:String(i)}));
  store.acknowledge([alerts[0].ackId]);
  assert.deepEqual(store.unread(alerts),alerts.slice(1));
});
