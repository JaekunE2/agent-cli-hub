'use strict';
const assert=require('node:assert/strict');
require('./sidechat-fixture.cjs')(async({p,change,jobs})=>{
  const sid=await p.evaluate(()=>state.terms.find(t=>t.id==='2').sessionId);
  const overview=await p.evaluate(()=>({terms:state.terms,live:[],consoles:[]}));
  const refresh=()=>p.evaluate(()=>refreshOverview());
  const mark=rev=>p.evaluate(({sid,rev})=>HUB_DIRECT_CLI.setRemoteCalls(sid,[
    {id:'dc-one',jobId:rev,status:'running',termId:'2',sessionId:sid,agent:'agy'}
  ],rev),{sid,rev});
  const check=()=>p.evaluate(sid=>[
    isDirectCallRunning(sid,'2'),HUB_DIRECT_CLI.hasRunning(sid),HUB_DIRECT_CLI.remoteRevision(sid)
  ],sid);
  let delay,release;
  await p.route('**/api/overview*',async r=>{
    const snapshot={...overview};
    if(delay)await delay;
    await r.fulfill({json:snapshot});
  });
  await mark('first');
  overview.directBusy={sessions:[sid],terms:['2']};
  await refresh();
  await change('1');
  assert.deepEqual(await check(),[true,true,'first']);
  delete overview.directBusy;
  await refresh();
  assert.deepEqual(await check(),[true,true,'first']);
  overview.directBusy={sessions:[],terms:[]};
  await refresh();
  assert.deepEqual(await check(),[false,false,'']);

  await mark('second');
  delay=new Promise(resolve=>{release=resolve});
  try{
    const pending=p.waitForRequest('**/api/overview*');
    await p.evaluate(()=>{window.waitingForOverview=refreshOverview()});
    await pending;
    await mark('newer');
  }finally{release()}
  await p.evaluate(()=>window.waitingForOverview);
  assert.deepEqual(await check(),[true,true,'newer']);
  await refresh();
  assert.deepEqual(await check(),[false,false,'']);
  assert.equal(jobs.length,0);
  console.log('PASS background completion, missing overview data and late overview isolation');
},390).catch(e=>{console.error(e);process.exitCode=1});
