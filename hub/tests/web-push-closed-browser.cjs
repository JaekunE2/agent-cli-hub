'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const site=await require('./web-push-site')();
  const relay=process.argv.includes('--relay')?'/h/alpha/':'';
  const ctx=await chromium.launchPersistentContext('',{channel:'chrome',headless:true,
    args:['--disable-gpu','--disable-features=NativeNotifications']});
  try{
    await ctx.grantPermissions(['notifications'],{origin:site.url});
    const controller=await ctx.newCDPSession(ctx.pages()[0]);
    const page=await ctx.newPage();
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
    // Don't query Chrome's notification store during showNotification.
    const worker=ctx.serviceWorkers()[0];
    await worker.evaluate(()=>{
      const reg=self.registration;
      const show=reg.showNotification.bind(reg);
      self.displayed=new Promise(resolve=>{
        reg.showNotification=(...args)=>{
          const task=show(...args);
          task.then(()=>resolve(true),()=>resolve(false));
          return task;
        };
      });
    });
    await page.close();
    // Wait for Chrome to detach the last client.
    for(let n=0;n<100 && !detached;n++)await new Promise(resolve=>setTimeout(resolve,50));
    assert.ok(id && detached,'last client detached');
    assert.ok(!ctx.pages().some(p=>p.url().startsWith(site.url)));
    await controller.send('ServiceWorker.deliverPushMessage',{
      registrationId:id,origin:site.url,
      data:JSON.stringify({agent:'codex',title:'결제 검증',status:'stopped',target:'term:7',text:'private'}),
    });
    const shown=await worker.evaluate(()=>Promise.race([self.displayed,
      new Promise(resolve=>setTimeout(()=>resolve(false),8000))]));
    assert.ok(shown,'showNotification completed');
    let notice;
    for(let n=0;n<80 && !notice;n++){
      notice=await worker.evaluate(async()=>{
        const [item]=await self.registration.getNotifications();
        if(!item)return;
        const fields={title:item.title,body:item.body,tag:item.tag,data:item.data};
        item.close();
        return fields;
      });
      if(!notice)await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.deepEqual(notice,{title:'결제 검증',body:'Codex · 작업이 중단됐습니다.',tag:'hub-'+relay+'term:7',data:{target:'term:7'}});
    assert.deepEqual(errors,[]);
    console.log('PASS stop notification with all Hub tabs closed');
  }finally{await ctx.close();await site.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
