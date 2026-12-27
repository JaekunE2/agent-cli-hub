'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const {promise,resolve}=Promise.withResolvers();
  try{
    const p=await b.newPage({viewport:{width:320,height:740},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(6500);
    const a='aaaaaaaa-bbbb-cccc-dddd-000000000002',other=a.slice(0,-1)+'1';
    const t={id:'2',startedAt:11,exited:null,sessionId:a,agent:'codex'},sent=[],errors=[];
    const select=async id=>{t.sessionId=id;await p.evaluate(()=>refreshOverview());};
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t]}}));
    await p.route('**/api/term/send',r=>{
      const d=r.request().postDataJSON();sent.push([d.expectedSessionId,d.text]);
      return r.fulfill({json:{ok:true}});
    });
    let n=0;
    await p.route('**/api/upload?*',async r=>{
      if(!n++){await promise;return r.fulfill({status:503,json:{error:'fixture'}});}
      return r.fulfill({json:{path:'D:/demo/a.txt'}});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const field=p.locator('[data-chat-prompt]:visible').first();
    await field.fill('alpha');
    await p.evaluate(()=>document.querySelector('.chat-comp-host')._setQuote({text:'quote A',index:1}));
    await p.locator('.chat-comp-host .fpick').first().setInputFiles({name:'a.txt',mimeType:'text/plain',buffer:Buffer.from('a')});
    await p.waitForSelector('[data-att-progress]');
    await select(other);
    resolve();
    assert.equal(await field.inputValue(),'');
    assert.equal(await p.locator('[data-chat-atts]:visible,[data-chat-quote]:visible').count(),0);
    await field.fill('beta');
    await field.press('Enter');
    await p.waitForFunction(()=>!chatOutboxes.size);
    await select(a);
    const retry=p.locator('[data-att-retry]');
    await retry.waitFor();
    await field.press('Enter');
    assert.equal(await field.inputValue(),'alpha');
    assert.deepEqual(sent,[[other,'beta']]);
    await retry.click();
    await p.waitForSelector('[data-att-ready]');
    await field.press('Enter');
    await p.waitForFunction(()=>!chatOutboxes.size);
    assert.equal(sent.length,2);
    assert.equal(sent[1][0],a);
    assert.match(sent[1][1],/quote A[\s\S]*a\.txt alpha/);
    assert.deepEqual(errors,[]);
    console.log('PASS draft, quote and retry follow the original conversation');
  }finally{resolve();await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
