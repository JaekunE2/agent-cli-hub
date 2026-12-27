'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const browser=await chromium.launch({args:['--disable-gpu']});
  let release;
  try{
    const p=await browser.newPage({viewport:{width:390,height:740}});
    p.setDefaultTimeout(6500);
    const sent=[], errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const block=new Promise(resolve=>release=resolve);
    await p.route('**/api/term/send',async route=>{
      sent.push(route.request().postDataJSON().id);
      await block;
      await route.fulfill({json:{ok:true}});
    });
    await p.addInitScript(()=>{
      window.HUB_RELAY=true;
      const original=window.fetch;
      window.fetch=async function(path,opts){
        if(path==='/api/term/send')window.sending=opts.signal;
        const r=await original(path,opts);
        if(path==='/api/term/send')window.ack=r.ok;
        return r;
      };
    });
    await p.goto(app.url+'/?open=t:1&tab=chat');
    const input=p.locator('[data-chat-prompt]:visible').first();
    await p.getByText('other',{exact:true}).waitFor();
    await input.fill('fixture send');
    const started=p.waitForRequest('**/api/term/send');
    await p.locator('.chat-comp-host .chat-reply-in button.primary').click();
    await started;
    await p.evaluate(()=>select({kind:'term',id:'2'},'chat'));
    await p.locator('.chat-live-pre').waitFor();
    await input.fill('new draft');
    assert.ok(await p.evaluate(()=>!window.sending?.aborted));
    release();
    await p.waitForFunction(()=>window.ack);
    assert.deepEqual(sent.map(String),['1']);
    assert.equal(await input.inputValue(),'new draft');
    assert.deepEqual(errors,[]);
    console.log('PASS one delivery to original session, draft in new session intact');
  }finally{release?.();await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
