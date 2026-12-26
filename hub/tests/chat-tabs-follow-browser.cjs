'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const run=require('./chat-storage-fixture');
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    await run(b,async({p,send,sent})=>{
      const ctx=p.context(),other=await ctx.newPage();
      await other.goto(p.url());
      await other.getByText('ready',{exact:true}).waitFor();
      const otherInput=other.locator('[data-chat-prompt]:visible').first();
      await ctx.setOffline(true);
      await otherInput.fill('먼저');
      await otherInput.press('Enter');
      await other.waitForFunction(()=>chatOutboxes.get('term:2')?.[0]?.offline);
      await send('나중');
      await p.waitForFunction(()=>chatOutboxes.get('term:2')?.length===2);
      await otherInput.fill('초안');
      await p.evaluate(()=>Object.defineProperty(navigator,'onLine',{value:false,configurable:true}));
      const follow=other.waitForRequest(req=>req.url().endsWith('/api/term/send') && req.postDataJSON().text==='나중');
      await ctx.setOffline(false);
      await follow;
      await other.waitForFunction(()=>!chatOutboxes.size);
      assert.deepEqual(sent.map(x=>x.text),['먼저','나중']);
      await p.evaluate(()=>{delete navigator.onLine;return refreshOverview()});
      await p.waitForFunction(()=>!chatOutboxes.size);
      assert.equal(sent.length,2);
      assert.equal(await otherInput.inputValue(),'초안');
      console.log('PASS surviving tab finds offline followers even with a local head');
    });
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
