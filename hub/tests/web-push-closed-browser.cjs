'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const site=await require('./web-push-site')();
  const relay=process.argv.includes('--relay')?'/h/alpha/':'';
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const ctx=await site.context(b);
    const controller=await ctx.newCDPSession(await ctx.newPage());
    const page=await ctx.newPage();
    await page.addInitScript(()=>{
      window.Notification=class {static permission='denied'};
      PushManager.prototype.getSubscription=async()=>null;
      PushManager.prototype.subscribe=async()=>{throw Error('unexpected subscription')};
    });
    let id,detached=false;
    const errors=[];
    ctx.on('weberror',e=>errors.push(e.error().name));
    controller.on('ServiceWorker.workerVersionUpdated',({versions})=>{
      for(const v of versions){
        if(v.scriptURL!==site.url+(relay||'/plugins/mobile-web/')+'sw.js'||v.status!=='activated')continue;
        if(v.controlledClients?.length)id=v.registrationId;
        else if(id===v.registrationId)detached=true;
      }
    });
    await controller.send('ServiceWorker.enable');
    await page.goto(site.url+(relay||'/')+'?t=fixture');
    if(relay)await page.evaluate(async()=>{await hubNotificationWorker();});
    await page.waitForFunction(()=>booted && navigator.serviceWorker.controller);
    const worker=ctx.serviceWorkers().find(w=>w.url()===site.url+(relay||'/plugins/mobile-web/')+'sw.js');
    assert.ok(worker,'activated worker');
    await page.close();
    // Wait for Chrome to detach the last client.
    for(let n=0;n<100 && !detached;n++)await new Promise(resolve=>setTimeout(resolve,50));
    assert.ok(id && detached,'last client detached');
    assert.ok(!ctx.pages().some(p=>p.url().startsWith(site.url)));
    const shown=await require('./web-push-contract.cjs').notice(worker,{
      agent:'codex',title:'결제 검증',status:'stopped',target:'term:7',text:'private'
    });
    assert.deepEqual(shown,[{title:'결제 검증',body:'Codex · 작업이 중단됐습니다.',tag:'hub-'+relay+'term:7',data:{target:'term:7'}}]);
    assert.deepEqual(errors,[]);
    console.log('PASS worker stop notification payload with all Hub tabs closed');
  }finally{await b.close();await site.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
