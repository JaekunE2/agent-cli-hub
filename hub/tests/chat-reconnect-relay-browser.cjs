'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const {app}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 const hold=Promise.withResolvers(),sent=[],errors=[],checks=[];
 let down=false;
 try{
  const p=await b.newPage({viewport:{width:1280,height:800}});
  p.setDefaultTimeout(7000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>window.HUB_RELAY=true);
  const terms=['1','2'].map(id=>({id,sessionId:'aaaaaaaa-bbbb-cccc-dddd-00000000000'+id,agent:'codex',status:'idle',startedAt:123,exited:null}));
  await p.route('**/api/overview*',r=>down?r.fulfill({status:503}):r.fulfill({json:{terms,features:{deliveryReceipts:true,deliveryLookup:true}}}));
  await p.route('**/api/term/send',async r=>{
    sent.push(r.request().postDataJSON());
    if(sent.length===1)await hold.promise;
    await r.fulfill({json:{ok:true}});
  });
  await p.route('**/api/term/delivery',async r=>{
    checks.push(r.request().postDataJSON());
    if(checks.length===1)await hold.promise;
    await r.fulfill({json:{ok:true,replayed:true}});
  });
  await p.goto(app.url+'/?open=t:1&tab=chat');
  const input=p.locator('[data-chat-prompt]:visible').first();
  const wait=p.waitForRequest('**/api/term/delivery');
  for(const msg of ['처음','다음']){
    await input.fill(msg);
    await input.press('Enter');
  }
  await wait;
  await p.evaluate(()=>select({kind:'term',id:'2'},'chat'));
  await input.fill('새 초안');
  down=true;
  await p.evaluate(()=>refreshOverview());
  assert.ok(await p.evaluate(()=>state.hubDown&&navigator.onLine));
  down=false;
  await p.evaluate(()=>refreshOverview());
  await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size,null,{timeout:3500});
  assert.deepEqual(sent.map(x=>[x.id,x.text]),[['1','처음'],['1','다음']]);
  assert.deepEqual(checks,[sent[0],sent[0]]);
  assert.equal(await input.inputValue(),'새 초안');
  assert.deepEqual(errors,[]);
  console.log('PASS relay reconnect while reading another session');
 }finally{hold.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
