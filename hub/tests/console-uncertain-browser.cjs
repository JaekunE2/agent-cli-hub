'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(6500);
    const errors=[],posts=[],checks=[];
    const sid='aaaaaaaa-bbbb-cccc-dddd-000000000003';
    let windowId='111';
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>window.HUB_RELAY=true);
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[],
      consoles:[{id:44,windowId,title:'external',pids:[44,55]}],
      live:[{pid:55,sessionId:sid,startedAt:200,cwd:'D:/demo',agent:'claude'}],
      features:{consoleReceipts:true,deliveryLookup:true}}}));
    await p.route('**/api/console/read?*',r=>r.fulfill({json:{ok:true,lines:['ready']}}));
    await p.route('**/api/console/send',r=>{
      posts.push(r.request().postDataJSON());
      return r.abort();
    });
    await p.route('**/api/console/delivery',r=>{
      checks.push(r.request().postDataJSON());
      return r.fulfill({status:409,json:{code:'DELIVERY_MISSING'}});
    });
    await p.goto(app.url);
    await p.waitForFunction(()=>booted&&state.consoles.length===1);
    await p.evaluate(session=>select({kind:'console',id:'44',session},'chat'),sid);
    const input=p.locator('[data-chat-prompt]:visible').first();
    await input.fill('keep this draft');
    await input.press('Enter');
    await p.locator('[data-chat-send-error]:visible').waitFor();
    assert.equal(await input.inputValue(),'keep this draft');
    assert.equal(posts.length,1);
    assert.deepEqual(checks,[posts[0],posts[0]]);
    const record=await p.evaluate(id=>chatSendRecovery.get(id),sid);
    assert.equal(record.uncertain,true);
    assert.equal(record.consoleTarget.expectedWindowId,'111');
    windowId='222';
    await p.evaluate(async()=>{await refreshOverview();document.querySelector('.chat-scroll')._triggerPoll()});
    await p.locator('.console-identity[data-readonly=true]').waitFor();
    assert.equal(posts.length,1);
    assert.deepEqual(errors,[]);
    console.log('PASS no resend after missing receipts, draft retained and replacement console locked');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
