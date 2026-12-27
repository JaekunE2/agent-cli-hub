'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
const storageTest=require('./chat-storage-fixture');
const held=p=>p.waitForFunction(()=>chatSendRecovery.get('term:2')?.heldId &&
  chatOutboxes.get('term:2')?.length===2);
async function check(browser,mode){
  await storageTest(browser,async({p,input,send,sent,pauseStorage})=>{
    const hold=Promise.withResolvers(),checks=[];
    await p.route('**/api/term/send',async r=>{
      sent.push(r.request().postDataJSON());
      if(sent.length===1 && mode!=='peer')await hold.promise;
      await r.fulfill({json:{ok:true}});
    });
    await p.route('**/api/term/delivery',r=>{
      checks.push(r.request().postDataJSON());
      if(mode==='accepted')return r.fulfill({json:{ok:true,replayed:true}});
      return r.fulfill({status:409,json:{code:'DELIVERY_MISSING'}});
    });
    try{
      await p.evaluate(pauseStorage,'fail');
      await send('A');
      await p.waitForFunction(()=>window.resumeStorage);
      await send('B');
      await send('C');
      await input.fill('작성 중');
      await p.evaluate(()=>resumeStorage());
      await held(p);
      if(mode==='peer'){
        const other=await p.context().newPage();
        await other.goto(p.url());
        await held(other);
        assert.equal(sent.length,0);
        await other.locator('[data-chat-dismiss]').click();
      }else{
        const first=p.waitForRequest('**/api/term/send');
        await p.locator('[data-chat-retry]').click();
        await first;
        await p.reload();
        hold.resolve();
        await input.waitFor();
      }
      await p.waitForFunction(()=>!chatSendRecovery.size&&!chatOutboxes.size);
      assert.deepEqual(sent.map(x=>x.text),mode==='peer'?['B','C']:
        mode==='accepted'?['A','B','C']:['A','A','B','C']);
      if(mode==='missing')assert.equal(sent[0].deliveryId,sent[1].deliveryId);
      assert.deepEqual(checks,mode==='peer'?[]:[sent[0]]);
      assert.equal(await input.inputValue(),'작성 중');
      console.log('PASS interrupted reservation and ordered recovery',mode);
    }finally{hold.resolve()}
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const mode of ['peer','missing','accepted'])await check(b,mode)}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
