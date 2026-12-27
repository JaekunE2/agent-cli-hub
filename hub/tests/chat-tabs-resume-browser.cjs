'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const run=require('./chat-storage-fixture');
async function check(b,mode){
  await run(b,async({p,send,sent})=>{
    const ctx=p.context();
    if(mode==='lan'){
      await ctx.addInitScript(()=>{
        delete window.BroadcastChannel;
        Object.defineProperty(navigator,'locks',{value:undefined});
      });
      await p.reload();
      await p.waitForFunction(()=>booted);
    }
    const other=await ctx.newPage();
    other.setDefaultTimeout(6000);
    await other.goto(p.url());
    const input=other.locator('[data-chat-prompt]:visible').first();
    await input.waitFor();
    await other.waitForFunction(()=>booted);
    await input.fill('작성 중인 새 초안');
    await ctx.setOffline(true);
    await p.waitForFunction(()=>!navigator.onLine);
    for(const msg of ['첫 번째','두 번째','세 번째'])await send(msg);
    await p.waitForFunction(()=>{
      const list=chatOutboxes.get('term:2');
      return list?.length===3&&list[0].offline&&list.every(j=>!j.entry.saving);
    });
    assert.equal(sent.length,0);
    if(mode==='survive')await p.evaluate(()=>{
      // A suspended writer misses the online event. The peer must not require pagehide.
      Object.defineProperty(navigator,'onLine',{value:false,configurable:true});
    });
    else if(mode!=='both')await p.goto('about:blank');
    await other.evaluate(()=>{state.chatEventsOnline=()=>true;state.hubDown=false});
    const before=Date.now();
    const last=ctx.waitForEvent('request',req=>req.url().endsWith('/api/term/send') && req.postDataJSON().text==='세 번째');
    await ctx.setOffline(false);
    await last;
    const ms=Date.now()-before;
    if(mode==='survive')assert.ok(ms<3000,'must resume before the periodic refresh');
    if(mode==='survive')await p.evaluate(()=>{delete navigator.onLine;return refreshOverview()});
    for(const page of mode==='survive'||mode==='both'?[p,other]:[other])
      await page.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.deepEqual(sent.map(item=>item.text),['첫 번째','두 번째','세 번째']);
    assert.equal(new Set(sent.map(item=>item.deliveryId)).size,3);
    assert.equal(await input.inputValue(),'작성 중인 새 초안');
    console.log('PASS surviving tab submits offline batch in order',mode,ms,'ms');
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const mode of ['depart','lan','survive','both'])await check(b,mode)}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
