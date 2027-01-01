'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./native-schedule-terminal.cjs')(async({post,get,pty,buf,restart,until,cwd})=>{
  const created=await post('',{name:'catch-up',prompt:'scheduled',target:{sessionId:'sample'},
    activate:true,trigger:{kind:'interval',everyMinutes:5},misfire:'run_once'});
  a.equal(created.status,201);
  const {item}=await created.json();
  a.equal(item.misfire,'run_once');
  const file=path.join(cwd,'data/schedules.json'),step=300000;
  const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
  const iso=ms=>new Date(ms).toISOString();
  let slot;
  await restart(()=>{
    const db=read(),schedule=db.schedules[0];
    slot=Date.now()-90000;
    schedule.trigger.anchorAt=iso(slot-3*step);
    schedule.nextRunAt=iso(slot-2*step);
    fs.writeFileSync(file,JSON.stringify(db));
  });
  await until(async()=> (await buf()).includes('received'));
  await until(()=>read().runs[0]?.status==='running');
  const {runs,schedules}=read();
  a.equal(runs.length,1);
  a.equal(Date.parse(runs[0].slotAt),slot);
  a.equal(Date.parse(runs[0].missedFromAt),slot-2*step);
  a.equal(Date.parse(runs[0].missedThroughAt),slot);
  a.equal(Date.parse(schedules[0].nextRunAt),slot+step);
  await pty('/meta',{meta:{turnEndedAt:Date.now()}});
  await until(()=>read().runs[0].status==='succeeded');
  await restart();
  const {items}=await get('/'+item.id+'/runs');
  a.equal(items.length,1);
  a.equal(Date.parse(items[0].missedFromAt),slot-2*step);
  a.equal(Date.parse(items[0].missedThroughAt),slot);
  a.equal(fs.readFileSync(path.join(cwd,'input-count'),'utf8'),'1');
  console.log('PASS run_once catches three missed slots once and retains the range across restart');
}).catch(e=>{console.error(e);process.exitCode=1});
