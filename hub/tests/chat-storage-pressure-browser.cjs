'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
const storageTest=require('./chat-storage-fixture');

async function check(browser,mode){
  await storageTest(browser,async({p,input,send,sent,pauseStorage,denyWrites})=>{
    const retry=p.locator('[data-chat-retry]');
    const held=()=>p.waitForFunction(()=>chatSendRecovery.get('term:2')?.error &&
      chatOutboxes.get('term:2')?.length===2);
    const visible=async()=>{
      await held();
      await p.locator('.pending-line').getByText('C',{exact:true}).waitFor();
      assert.deepEqual(await p.locator('.pending-line .msg-body').allTextContents(),['B','C']);
      assert.equal(await input.inputValue(),'draft');
      assert.deepEqual(sent,[]);
    };
    await p.evaluate(pauseStorage,'fail');
    await send('A');
    await p.waitForFunction(()=>window.resumeStorage);
    await p.evaluate(denyWrites);
    await send('B');
    await send('C');
    await input.fill('draft');
    await p.evaluate(()=>resumeStorage());
    await visible();
    if(mode!=='same'){
      if(mode==='full')await p.addInitScript(denyWrites);
      await p.reload();
      await visible();
    }
    if(mode!=='recovered'){
      await retry.click();
      await visible();
      await p.evaluate(()=>allowWrites());
    }
    await retry.click();
    await p.waitForFunction(()=>!chatSendRecovery.size&&!chatOutboxes.size);
    assert.deepEqual(sent.map(x=>x.text),['A','B','C']);
    assert.equal(new Set(sent.map(x=>x.deliveryId)).size,3);
    assert.equal(await input.inputValue(),'draft');
    console.log('PASS blocked device writes and retained queue',mode);
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const mode of ['same','recovered','full'])await check(b,mode)}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
