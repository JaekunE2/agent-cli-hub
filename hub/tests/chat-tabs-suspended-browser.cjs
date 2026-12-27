'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const run=require('./chat-storage-fixture');

async function check(b,mode){
  await run(b,async({p,send,sent})=>{
    const ctx=p.context(),other=await ctx.newPage();
    await other.addInitScript(()=>{delete window.BroadcastChannel});
    await other.goto(p.url());
    await other.getByText('ready',{exact:true}).waitFor();
    const draft=other.locator('[data-chat-prompt]:visible').first();
    await draft.fill('keep me');
    await other.evaluate(()=>{
      state.chatEventsOnline=()=>true;
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await ctx.setOffline(true);
    await send('first');
    await send('last');
    await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[1]?.entry.saving===false);
    await p.goto('about:blank');
    await ctx.setOffline(false);
    const last=other.waitForRequest(r=>r.url().endsWith('/api/term/send')&&r.postDataJSON().text==='last',{timeout:3100}).catch(()=>null);
    await other.evaluate(mode=>{
      delete document.hidden;
      if(mode==='cache')window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
      else document.dispatchEvent(new Event('visibilitychange'));
    },mode);
    const result=await last;
    assert.ok(result,'suspended receiver did not resume');
    await other.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.deepEqual(sent.map(x=>x.text),['first','last']);
    assert.equal(await draft.inputValue(),'keep me');
    console.log('PASS suspended tab without cross-tab events',mode);
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const mode of ['visible','cache'])await check(b,mode)}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
