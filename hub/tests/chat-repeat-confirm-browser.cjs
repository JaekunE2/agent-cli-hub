'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
 const {app,data}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 const first=Promise.withResolvers(),second=Promise.withResolvers(),sent=[];
 const term={id:'2',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',agent:'codex',status:'idle',exited:null,startedAt:123};
 try{
  const p=await b.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(7000);
  data.messages.splice(0,Infinity,{role:'assistant',text:'ready'});
  await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[term],features:{deliveryReceipts:true,deliveryLookup:true}}}));
  await p.route('**/api/term/send',async r=>{
   sent.push(r.request().postDataJSON().text);
   if(sent.length===1)await first.promise;
   if(sent.length===2){
    await second.promise;
    return r.fulfill({json:{ok:false,delivery:'unconfirmed'}});
   }
   await r.fulfill({json:{ok:true}});
  });
  await p.route('**/api/term/delivery',r=>r.fulfill({status:409,json:{code:'DELIVERY_MISSING'}}));
  const ready=()=>p.getByText('ready',{exact:true}).waitFor();
  const reopen=async()=>{
   await p.evaluate(()=>select({kind:'home'},'home'));
   await p.evaluate(()=>select({kind:'term',id:'2'},'chat'));
   await ready();
  };
  const poll=()=>p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
  const echo=async()=>{
   data.messages.push({role:'user',text:'계속',ts:new Date().toISOString()});
   data.rev++;
   await poll();
   await p.locator('.msg.user[data-gi="'+(data.rev-1)+'"]').waitFor();
  };
  await p.goto(app.url+'/?open=t:2&tab=chat');
  await ready();
  const input=p.locator('[data-chat-prompt]:visible').first();
  const started=p.waitForRequest('**/api/term/send');
  for(const msg of ['계속','계속','다음']){
   await input.fill(msg);
   await input.press('Enter');
   await p.waitForFunction(i=>!i.value,await input.elementHandle());
  }
  await input.fill('초안');
  await started;
  const followed=p.waitForRequest('**/api/term/send');
  first.resolve();
  await followed;
  await reopen();
  await echo();
  second.resolve();
  await p.waitForFunction(()=>chatSendRecovery.get('term:2')?.error);
  await reopen();
  await poll();
  assert.ok(await p.evaluate(()=>chatSendRecovery.get('term:2')?.uncertain));
  assert.deepEqual(sent,['계속','계속']);
  await echo();
  await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
  assert.deepEqual(sent,['계속','계속','다음']);
  assert.equal(await input.inputValue(),'초안');
  console.log('PASS each repeated send needs a separate echo across navigation');
 }finally{first.resolve();second.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
