'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const delay=require('node:timers/promises').setTimeout;
function seed(cwd){
  const file=cwd+'/data/schedules.json',target={cli:'codex',accountId:'default',cwd};
  // A missing folder makes a valid subscription report an error without dispatching a command.
  const event={state:'active',revision:1,nativeFolder:true,nativeTimer:true,target,
    nextRunAt:null,trigger:{kind:'event',event:'file',target:cwd+'/not-present'}};
  const prior={fallbackAccountId:'former'};
  const schedules=[
    {...event,id:randomUUID(),name:'Old account',target:{...target,...prior}},
    {...event,id:randomUUID(),name:'Old test',verification:{path:'old.test.js',behavior:'previous'}},
    {...event,id:randomUUID(),name:'Valid subscription'},
    {...event,id:randomUUID(),name:'Expired hold',held:true,holdUntil:new Date(Date.now()-1000).toISOString(),
      target:{...target,...prior},trigger:{kind:'interval',everyMinutes:60,anchorAt:new Date().toISOString()},
      nextRunAt:new Date(Date.now()+3600_000).toISOString()}
  ];
  fs.writeFileSync(file,JSON.stringify({schemaVersion:1,seq:1,schedules,runs:[],manualRequests:{}}));
  return {schedules,read:()=>JSON.parse(fs.readFileSync(file))};
}
require('./phase-fixture.cjs')(seed,async({data:{schedules,read}})=>{
  const until=Date.now()+14_000;
  while(Date.now()<until){
    const {schedules:rows}=read();
    if(rows[2].eventError&&!rows[3].held)break;
    await delay(150);
  }
  const {schedules:rows,runs}=read();
  a.ok(rows[2].eventError,'A supported subscription must process the missing folder');
  a.equal(rows[3].held,false);
  a.equal(rows[3].holdUntil,undefined);
  a.equal(rows[3].stateHistory[0].action,'release');
  a.equal(rows[3].nextRunAt,schedules[3].nextRunAt);
  a.deepEqual(rows[3].target,schedules[3].target);
  a.deepEqual(runs,[]);
  a.deepEqual(rows.slice(0,2),schedules.slice(0,2));
  console.log('PASS legacy event sources remain untouched, valid subscription runs, pending hold releases normally');
},{schedules:true}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1});
