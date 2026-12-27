'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1280]){
      const f=require('./console-delivery-fixture')();
      const p=await b.newPage({viewport:{width,height:810},isMobile:width===390});
      const gate=Promise.withResolvers(),hold=Promise.withResolvers();
      const posts=[],checks=[],states=[],errors=[];
      f.hub.sleep=()=>gate.promise;
      p.setDefaultTimeout(8500);
      p.on('pageerror',e=>errors.push(e.message));
      try{
        await p.addInitScript(()=>window.HUB_RELAY=true);
        await p.goto(app.url);
        await p.waitForFunction(()=>booted);
        await p.route('**/api/console/send',async r=>{
          const input=r.request().postDataJSON();
          posts.push(input);
          const send=f.request(input);
          if(width===390)return r.fulfill({status:503,body:''});
          await send;
          await hold.promise;
          await r.abort().catch(()=>{});
        });
        await p.route('**/api/console/delivery?poll=1',async r=>{
          const body=r.request().postDataJSON();
          checks.push(body);
          const json=await f.request(body,'/api/console/delivery?poll=1');
          states.push(json.status);
          await r.fulfill({status:json.status,json});
          gate.resolve();
        });
        await p.evaluate(body=>{
          Object.assign(state.features,{consoleReceipts:true,deliveryLookup:true,receiptPolling:true});
          window.pending=0;
          api('/api/console/send',{method:'POST',body,onDeliveryUnknown(){pending++}})
            .then(r=>window.done=r);
        },{...f.body,text:'한글 😀'.repeat(5000)});
        await p.waitForFunction(()=>window.done);
        assert.deepEqual(await p.evaluate(()=>[pending,done.ok,done.replayed]),[1,true,true]);
        assert.equal(posts.length,1);
        assert.deepEqual(states,[202,200]);
        assert.ok(JSON.stringify(checks[0]).length<150);
        assert.deepEqual(checks[0],checks[1]);
        assert.equal(checks[0].deliveryId,posts[0].deliveryId);
        assert.deepEqual(f.actions.map(q=>q.text||q.keys),[posts[0].text,['enter']]);
        assert.deepEqual(errors,[]);
        console.log('PASS compact pending receipt and one console dispatch',width);
      }finally{gate.resolve();hold.resolve();await p.close();f.close()}
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
