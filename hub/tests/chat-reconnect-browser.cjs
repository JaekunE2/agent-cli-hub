'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const storageTest=require('./chat-storage-fixture');

async function check(browser,mode){
  await storageTest(browser,async({p,input,send})=>{
    const hold=Promise.withResolvers(), sent=[], checks=[];
    await p.route('**/api/term/send',async r=>{
      sent.push(r.request().postDataJSON());
      if(sent.length===1){
        await hold.promise;
        if(mode==='failed')return r.abort('internetdisconnected');
      }
      await r.fulfill({json:{ok:true}});
    });
    await p.route('**/api/term/delivery',async r=>{
      checks.push(r.request().postDataJSON());
      if(mode==='probe' && checks.length===1)await hold.promise;
      await r.fulfill({json:{ok:true,replayed:true}});
    });
    try{
      const write=p.waitForRequest('**/api/term/send');
      const first=mode==='probe' && p.waitForRequest('**/api/term/delivery');
      await send('처음');
      await write;
      if(first)await first;
      await p.context().setOffline(true);
      if(mode==='failed')hold.resolve();
      await send('다음');
      await input.fill('새 초안');
      if(mode==='failed')await p.getByText('재연결 후 접수 확인',{exact:true}).first().waitFor();
      if(mode==='stalled')await p.waitForTimeout(1450);
      assert.equal(sent.length,1);
      assert.equal(checks.length,Number(!!first));
      const start=Date.now();
      await p.context().setOffline(false);
      await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size,null,{timeout:3500});
      const ms=Date.now()-start;
      hold.resolve();
      await p.evaluate(()=>window.dispatchEvent(new Event('online')));
      await p.waitForTimeout(150);
      assert.deepEqual(sent.map(x=>x.text),['처음','다음']);
      assert.notEqual(sent[0].deliveryId,sent[1].deliveryId);
      assert.deepEqual(checks,Array(first?2:1).fill(sent[0]));
      assert.equal(await input.inputValue(),'새 초안');
      console.log('PASS one delivery after reconnect',mode,ms,'ms');
    }finally{hold.resolve()}
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const mode of ['stalled','failed','probe'])await check(b,mode)}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
