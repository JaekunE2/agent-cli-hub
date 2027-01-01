'use strict';
const a=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
require('./review-fallback-fixture.cjs')(async({create,send,models,cli,local,state})=>{
  const versions=['1.0.0','1.1.0'].map(number=>({number,goal:'test'}));
  const {p,board,complete}=await create('rate',[local],'card pending',{versions});
  const settings={...p.reviewSettings,autoFallback:true};
  await complete({},401,{'x-token':'invalid-fixture'});
  await complete({},403,{'x-real-ip':'192.0.2.1'});
  await complete({target:local},400);
  for(const bad of [{source:'unknown'},{autoFallback:1},{fallbacks:[cli('bad name')]},
      {fallbacks:Array(21).fill(local)}]){
    await send('',{...p,reviewSettings:{...settings,...bad}},400);
  }
  a.equal((await board()).revision,p.revision);
  a.deepEqual(models(),[]);
  a.equal(state.calls.length,0);

  // Hold the selected fallback open while testing both stale and fresh revisions.
  const result=complete();
  try{
    const end=Date.now()+6000;
    while(!state.pause?.length&&Date.now()<end)await delay(25);
    a.equal(state.pause?.length,1);
    const current=await board();
    a.equal(current.tasks[0].reviewStatus,'reviewing');
    a.equal(current.tasks[0].reviewExecution.selectionReason,'rate-limit');
    a.ok(current.revision>p.revision);
    await send('',{...p,reviewSettings:settings},409);
    await send('',{...current,reviewSettings:settings},409);
    await send('',{...current,tasks:current.tasks.map(t=>({...t,version:'1.1.0'}))},409);
    a.equal((await complete()).alreadyRunning,true);
    const unchanged=await board();
    a.equal(unchanged.revision,current.revision);
    a.deepEqual(unchanged.reviewSettings,p.reviewSettings);
    a.equal(unchanged.tasks[0].version,current.tasks[0].version);
  }finally{
    for(const resume of state.pause||[])resume();
    await result;
  }
  a.equal((await result).approved,true);
  a.equal((await board()).tasks[0].stage,'done');
  a.deepEqual(models(),['rate']);
  a.equal(state.calls.length,1);
  console.log('PASS local permissions, review configuration, stale revision, settings/version locks and duplicate review');
}).catch(e=>{console.error(e);process.exitCode=1});
