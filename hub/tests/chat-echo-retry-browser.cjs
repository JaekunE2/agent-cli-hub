'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

async function verify(browser,offline,rejected){
  const {app,data}=await require('./chat-session-fixture')();
  const p=await browser.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
  const held=Promise.withResolvers(), writes=[];
  const term={id:'2',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',agent:'codex',status:'idle',exited:null,startedAt:123};
  try{
    p.setDefaultTimeout(8500);
    data.messages.splice(0,Infinity,{role:'assistant',text:'ready'+(!rejected&&offline?'\n\n이전 기록'.repeat(20):'')});
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[term],features:{deliveryReceipts:true,deliveryLookup:true}}}));
    await p.route('**/api/term/send',async r=>{
      writes.push(r.request().postDataJSON());
      if(writes.length===1){
        await held.promise;
        return r.fulfill({json:{ok:false,delivery:rejected?'not-sent':'unconfirmed',error:'rejected'}});
      }
      await r.fulfill({json:{ok:true}});
    });
    await p.route('**/api/term/delivery',r=>r.fulfill({status:409,json:{code:'DELIVERY_MISSING'}}));
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await p.getByText('ready',{exact:true}).waitFor();
    const input=p.locator('[data-chat-prompt]:visible').first();
    if(offline)await p.context().setOffline(true);
    const sent=p.waitForRequest('**/api/term/send');
    await input.fill('테스트');
    await input.press('Enter');
    await p.waitForFunction(i=>!i.value,await input.elementHandle());
    await input.fill('초안');
    if(offline)await p.context().setOffline(false);
    await sent;
    data.messages.push({role:'user',text:'테스트',ts:new Date().toISOString()});
    data.rev++;
    await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[0]?.entry.confirmed);
    const rows=p.locator('.msg.user .msg-body');
    assert.deepEqual(await rows.allTextContents(),['테스트']);
    held.resolve();
    if(rejected)await p.locator('[data-chat-retry]').click();
    await p.waitForFunction(()=>!chatSendRecovery.size&&!chatOutboxes.size);
    assert.equal(writes.length,rejected?2:1);
    assert.ok(writes[0].deliveryId);
    assert.equal(new Set(writes.map(r=>r.deliveryId)).size,1);
    if(!rejected){
      const feed=p.locator('.chat-scroll'),chip=p.locator('.chat-bottom-float button');
      if(offline){
        await feed.evaluate(e=>e.scrollTop=0);
        await chip.tap();
      }
      await p.waitForFunction(()=>ChatFeed.atEnd(document.querySelector('.chat-scroll')));
      await chip.waitFor({state:'hidden'});
      await p.locator('.msg.user[data-gi="1"]').waitFor();
      assert.deepEqual(await rows.allTextContents(),['테스트']);
    }
    assert.equal(await input.inputValue(),'초안');
    console.log('PASS echo before acknowledgement', {offline,rejected});
  }finally{held.resolve();await p.context().close();await app.close()}
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    await verify(b,false,true);
    await verify(b,true,true);
    await verify(b,true,false);
    await verify(b,false,false);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
