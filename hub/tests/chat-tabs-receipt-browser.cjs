'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const run=require('./chat-storage-fixture');
async function check(b,mode){
  await run(b,async({p,send,sent})=>{
    const ctx=p.context(),other=await ctx.newPage(),checks=[];
    await other.goto(p.url());
    await other.getByText('ready',{exact:true}).waitFor();
    const input=other.locator('[data-chat-prompt]:visible').first();
    await input.fill('따로 입력 중');
    const release=Promise.withResolvers();
    await p.route('**/api/term/send',async r=>{
      sent.push(r.request().postDataJSON());
      await release.promise;
      await r.abort().catch(()=>{});
    });
    await ctx.route('**/api/term/delivery',r=>{
      checks.push(r.request().postDataJSON());
      if(mode==='accepted')return r.fulfill({json:{ok:true,replayed:true}});
      return r.fulfill({status:409,json:{code:'DELIVERY_MISSING'}});
    });
    try{
      const first=p.waitForRequest('**/api/term/send');
      await send('첫 요청');
      await first;
      await send('두 번째');
      await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[1]?.entry.saving===false);
      const last=other.waitForRequest(r=>r.url().endsWith('/api/term/send')&&r.postDataJSON().text==='두 번째');
      await p.goto('about:blank');
      await last;
      await other.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
      assert.deepEqual(checks,[sent[0]]);
      if(mode==='missing')assert.deepEqual(sent[1],sent[0]);
      assert.deepEqual(sent.map(x=>x.text),mode==='missing'?['첫 요청','첫 요청','두 번째']:['첫 요청','두 번째']);
      assert.equal(await input.inputValue(),'따로 입력 중');
      console.log('PASS surviving tab verifies the original receipt before following up',mode);
    }finally{release.resolve()}
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const mode of ['accepted','missing'])await check(b,mode)}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
