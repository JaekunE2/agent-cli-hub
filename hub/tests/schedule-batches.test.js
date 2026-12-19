'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {pollEvents}=require('../schedule-events');
for(const size of [21,25,100])test('deliver all '+size+' event names across reload and full queue',async()=>{
  const item={id:'s',trigger:{kind:'event',event:'issues'},overlap:'queue',revision:1};
  const data={runs:[],schedules:[item]};
  let rows=[];
  const poll=init=>pollEvents(data.schedules[0],data,Date.now(),async()=>rows,init);
  await poll(true);
  rows=Array.from({length:size},(_,i)=>i+'-'+(size===100?'가'.repeat(100):'a'));
  await poll();
  rows.push('next');
  await poll();
  assert.equal(data.runs.length,1);
  for(let i=0;i<15 && data.runs[0].status==='queued';i++){
    data.runs[0].status='succeeded';
    data.schedules=JSON.parse(JSON.stringify(data.schedules));
    await poll();
  }
  assert.deepEqual(data.runs.reverse().flatMap(r=>r.eventData.entries),rows);
});
