'use strict';
const a=require('node:assert/strict');
module.exports=async ctx=>{
  const {p,id,width}=ctx,sid=id(width+5),termId=String(width);
  const start=require('./transport-parity-job.cjs');
  const term=await start(ctx,{termId,callId:'dc-anon'});
  let remote,second;
  const writes=[];
  p.on('request',r=>{
    if(r.method()==='POST'&&r.url().includes('/transcript/sidechat'))writes.push(1);
  });
  try{
    const {t,feed}=await require('./transport-parity-term.cjs')(p,'',termId);
    const body=feed.locator('[data-direct-body]');
    await body.filter({hasText:term.reply}).waitFor();
    await term.step();
    await feed.evaluate(el=>el._triggerPoll());
    await body.filter({hasText:term.reply}).waitFor();
    remote=await start(ctx,{sessionId:sid,callId:'dc-one'});
    second=await start(ctx,{sessionId:sid,callId:'dc-two'});
    t.sessionId=sid;
    await p.evaluate(()=>refreshOverview());
    await feed.locator('[data-gi="119"]').waitFor({state:'attached'});
    await feed.evaluate(el=>el._triggerPoll());
    await body.nth(1).waitFor();
    a.equal(await body.count(),2);
    a.equal(await feed.locator('[data-direct-id="dc-anon"]').count(),0);
    await second.step();
    await remote.step(true);
    await feed.evaluate(el=>el._triggerPoll());
    const cards=feed.locator('.msg-direct-a');
    await cards.filter({hasText:remote.reply}).waitFor();
    const busy=()=>p.evaluate(({sid,termId})=>isDirectCallRunning(sid,termId),{sid,termId});
    a.ok(await busy());
    await term.step(true);
    await second.step(true);
    await feed.evaluate(el=>el._triggerPoll());
    await cards.filter({hasText:second.reply}).waitFor();
    a.equal(await cards.count(),2);
    a.equal(await busy(),false);
    a.equal(await body.count(),0);
    a.deepEqual(writes,[]);
  }finally{term.close();remote?.close();second?.close()}
};
