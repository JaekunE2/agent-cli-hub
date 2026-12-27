'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const storageTest=require('./chat-storage-fixture');

async function check(b,mode,full=false){
  await storageTest(b,async({p,input,send,open,denyWrites})=>{
    const sent=[],checks=[],hold=Promise.withResolvers();
    await p.route('**/api/term/send',async r=>{
      sent.push(r.request().postDataJSON());
      if(sent.length===1){await hold.promise;return r.abort('internetdisconnected')}
      return r.fulfill({json:{ok:true}});
    });
    await p.route('**/api/term/delivery',async r=>{
      checks.push(r.request().postDataJSON());
      if(full && checks.length===1)await p.evaluate(denyWrites);
      if(checks.length>1 && mode==='accepted')return r.fulfill({json:{ok:true,replayed:true}});
      return r.fulfill({status:409,json:{code:checks.length===1?'DELIVERY_UNKNOWN':'DELIVERY_MISSING'}});
    });
    const response=p.waitForResponse('**/api/term/delivery');
    try{
      await send('보낸 요청');
      await send('다음 요청');
      await input.fill('다음 초안');
      await (await response).finished();
      if(full)await p.waitForFunction(()=>Object.keys(localStorage).some(k=>k.includes(':held:')&&localStorage[k]==='check'));
      else await p.evaluate(()=>new Promise(requestAnimationFrame));
      if(mode==='offline'){
        await p.context().setOffline(true);
        hold.resolve();
        await p.waitForFunction(()=>chatSendRecovery.get('term:2')?.uncertain);
        await p.goto('about:blank');
        await p.context().setOffline(false);
        await open();
      }else{
        await p.reload();
        hold.resolve();
        await input.waitFor();
      }
      if(mode!=='accepted'){
        await p.waitForFunction(()=>chatSendRecovery.get('term:2')?.uncertain && chatOutboxes.size);
        await p.locator('[data-chat-retry]').click();
        await p.locator('.hub-confirm-text').getByText(/이미 받았을 수/).first().waitFor();
        await p.keyboard.press('Escape');
        assert.deepEqual(sent.map(x=>x.text),['보낸 요청']);
        await p.locator('[data-chat-dismiss]').click();
      }
      await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
      assert.deepEqual(checks,Array(mode==='offline'?1:2).fill(sent[0]));
      assert.deepEqual(sent.map(x=>x.text),['보낸 요청','다음 요청']);
      assert.equal(await input.inputValue(),'다음 초안');
      if(full)assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes(':held:'))),[]);
      console.log('PASS uncertain receipt',mode,{full});
    }finally{hold.resolve()}
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const mode of ['missing','accepted','offline'])await check(b,mode);
    for(const mode of ['missing','accepted'])await check(b,mode,true);
  }
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
