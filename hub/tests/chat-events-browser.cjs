'use strict';
const a=require('node:assert/strict');
require('./chat-runtime-events.cjs')(false,async({pages,append})=>{
  await pages[0].page.waitForTimeout(2150);
  for(const {calls} of pages)a.deepEqual(calls,[],'No traffic for another chat or a quiet turn');
  const text='이벤트로 수신한 메시지';
  const start=performance.now();
  append(text);
  await Promise.all(pages.map(async({page,width})=>{
    await page.getByText(text,{exact:true}).waitFor({timeout:1600});
    const elapsed=performance.now()-start;
    console.log(width,Math.round(elapsed),'ms');
    a.ok(elapsed<750,'First burst took '+Math.round(elapsed)+' ms');
    a.ok(await page.evaluate(()=>change.sessionId===currentSessionId()));
  }));
  await pages[0].page.waitForTimeout(900);
  await Promise.all(pages.map(async({page,calls,width})=>{
    a.deepEqual(calls,['/api/transcript','/api/term/read']);
    calls.length=0;
    await page.evaluate(async()=>{
      for(let i=0;i<10;i++){
        notify(change);
        await new Promise(r=>setTimeout(r,40));
      }
    });
    const reads=()=>calls.filter(p=>p==='/api/transcript').length;
    a.equal(reads(),1);
    await page.waitForTimeout(650);
    a.equal(reads(),2);
    console.log('PASS SSE · 2.15s idle · 20 updates in 1 read · trailing batch',width);
  }));
}).catch(e=>{console.error(e);process.exitCode=1});
