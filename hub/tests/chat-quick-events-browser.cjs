'use strict';
const a=require('node:assert/strict');
require('./chat-runtime-events.cjs')(true,async({pages,append})=>{
  await pages[0].page.waitForTimeout(250);
  for(const {calls} of pages)a.equal(calls.filter(s=>s==='/api/transcript').length,0);
  const start=performance.now();
  append('Quick events test');
  await Promise.all(pages.map(async({page,calls,width})=>{
    await page.getByText('Quick events test',{exact:true}).waitFor({timeout:1300});
    console.log(width,Math.round(performance.now()-start),'ms');
    a.ok(await page.evaluate(()=>change.sessionId===currentSessionId()));
    await page.waitForTimeout(300);
    a.equal(calls.filter(s=>s==='/api/transcript').length,1);
  }));
  append('Fallback message');
  await Promise.all(pages.map(async({page,calls,width})=>{
    await page.evaluate(()=>socket.close());
    await page.waitForFunction(()=>!state.chatEventsOnline());
    await page.getByText('Fallback message',{exact:true}).waitFor({timeout:1500});
    await page.waitForFunction(()=>state.chatEventsOnline(),null,{timeout:8000});
    a.ok(!calls.includes('/api/events'));
    console.log('PASS WebSocket · 20 updates in 1 read · disconnect, fallback and reconnect',width);
  }));
}).catch(e=>{console.error(e);process.exitCode=1});
