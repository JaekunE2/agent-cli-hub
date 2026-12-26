'use strict';
const assert = require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const held=Promise.withResolvers(), accepted=Promise.withResolvers();
  const sent=[],checks=[],errors=[];
  const term={id:'2',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',agent:'codex',status:'idle',exited:null,startedAt:123};
  try {
    const p=await b.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5500);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>window.HUB_RELAY=true);
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[term],features:{deliveryReceipts:true,deliveryLookup:true}}}));
    await p.route('**/api/term/send',async r=>{
      sent.push(r.request().postDataJSON());
      if(sent.length===1)await held.promise;
      await r.fulfill({json:{ok:true}});
    });
    await p.route('**/api/term/delivery',async r=>{
      checks.push(r.request().postDataJSON());
      await accepted.promise;
      await r.fulfill({json:{ok:true,replayed:true}});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const input=p.locator('[data-chat-prompt]:visible').first();
    const receipt=p.waitForRequest('**/api/term/delivery');
    for(const msg of ['첫 번째','두 번째']){
      await input.fill(msg);
      await input.press('Enter');
      await p.waitForFunction(i=>!i.value,await input.elementHandle());
    }
    await input.fill('다음 초안');
    const check=await receipt;
    assert.equal(sent.length,1);
    assert.ok(sent[0].deliveryId);
    assert.deepEqual(check.postDataJSON(),sent[0]);
    accepted.resolve();
    await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.deepEqual(sent.map(x=>x.text),['첫 번째','두 번째']);
    assert.notEqual(sent[0].deliveryId,sent[1].deliveryId);
    held.resolve();
    await p.waitForTimeout(1300);
    assert.equal(checks.length,1);
    assert.equal(sent.length,2);
    assert.equal(await input.inputValue(),'다음 초안');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem(CHAT_RECOVERY_KEY)),null);
    assert.deepEqual(errors,[]);
    console.log('PASS one ordered send per message through stalled acknowledgement, draft unchanged');
  }finally{accepted.resolve();held.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
