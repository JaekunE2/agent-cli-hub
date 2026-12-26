'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const run=require('./chat-storage-fixture');

(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    await run(b,async({p,send,sent})=>{
      const ctx=p.context(),other=await ctx.newPage(),checks=[];
      await other.addInitScript(()=>{delete window.BroadcastChannel});
      await other.goto(p.url());
      await other.getByText('ready',{exact:true}).waitFor();
      const gate=Promise.withResolvers();
      await p.route('**/api/term/send',async r=>{
        sent.push(r.request().postDataJSON());
        await gate.promise;
        await r.abort('internetdisconnected').catch(()=>{});
      });
      await other.route('**/api/term/delivery',r=>{
        checks.push(r.request().postDataJSON());
        return r.fulfill({json:{ok:true,replayed:true}});
      });
      const wake=()=>other.evaluate(()=>{
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
      });
      try{
        const write=p.waitForRequest('**/api/term/send');
        await send('in flight');
        await write;
        await wake();
        await other.waitForTimeout(260);
        assert.equal(await other.evaluate(()=>chatOutboxes.size+chatSendRecovery.size),0);
        assert.deepEqual(checks,[]);
        await ctx.setOffline(true);
        gate.resolve();
        await p.getByText('재연결 후 접수 확인',{exact:true}).first().waitFor();
        await p.evaluate(()=>Object.defineProperty(navigator,'onLine',{value:false,configurable:true}));
        await ctx.setOffline(false);
        const done=other.waitForResponse('**/api/term/delivery',{timeout:3000});
        await wake();
        await done;
        await other.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
        await p.evaluate(()=>{delete navigator.onLine;return refreshOverview()});
        await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
        assert.deepEqual(checks,[sent[0]]);
        assert.equal(sent.length,1);
        console.log('PASS missed handoff checks the receipt only after disconnect');
      }finally{gate.resolve()}
    });
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
