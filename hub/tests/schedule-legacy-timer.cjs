'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),delay=require('node:timers/promises').setTimeout;
// No executable is present. Every supported timer is held and can only record a skip.
function seed(cwd){
  const target={cli:'codex',accountId:'default',cwd,referenceDirs:[]},now=Date.now();
  const schedules=['Before','Account','After account','Test','After test'].map((name,i)=>{
    const at=now-(5-i)*1000;
    return {name,id:randomUUID(),state:'active',revision:1,held:i%2===0,
      nativeTimer:true,nativeFolder:true,prompt:'fixture',misfire:'run_once',overlap:'skip',
      target:i===1?{...target,fallbackAccountId:'former'}:target,
      ...(i===3?{verification:{path:'old.test.js',behavior:'former check'}}:{}),
      trigger:{kind:'interval',everyMinutes:60,anchorAt:new Date(at-3600_000).toISOString()},
      nextRunAt:new Date(at).toISOString()};
  });
  const file=cwd+'/data/schedules.json';
  fs.writeFileSync(file,JSON.stringify({schemaVersion:1,seq:1,schedules,runs:[],manualRequests:{}}));
  return {schedules,read:()=>JSON.parse(fs.readFileSync(file))};
}
require('./phase-fixture.cjs')(seed,async({data:{schedules,read},post})=>{
  const skipped=async index=>{
    const end=Date.now()+7500;
    do{
      if(read().runs.some(r=>r.scheduleId===schedules[index].id&&r.reason==='HELD'))return true;
      await delay(150);
    }while(Date.now()<end);
    return false;
  };
  a.ok(await skipped(0),'Initial held timer should progress');
  const stalled=[];
  for(const i of [1,3]){
    const stale=schedules[i];
    if(!await skipped(i+1))stalled.push(stale.name);
    a.deepEqual(read().schedules[i],stale);
    a.equal((await post('schedules/'+stale.id+'/pause',{revision:1})).status,200);
    a.ok(await skipped(i+1),'Held timer should progress after pausing the prior timer');
  }
  const {runs}=read();
  a.equal(runs.length,3);
  a.ok(runs.every(r=>r.status==='skipped'&&r.reason==='HELD'));
  a.deepEqual(stalled,[],'A timer needing manual review must not block subsequent schedules');
  console.log('PASS unsupported account and verification timers stay dormant, all three held timers progress');
},{schedules:true}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1});
