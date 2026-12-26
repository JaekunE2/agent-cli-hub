'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const storageTest=require('./chat-storage-fixture');

async function check(browser,mode){
  await storageTest(browser,async({p,input,open,send,sent,pauseStorage})=>{
    const reading=mode.startsWith('read');
    const reload=mode==='reload';
    const abort=mode==='fail'||reload;
    const offline=value=>p.context().setOffline(value);
    if(reading||mode==='offline')await offline(true);
    if(!reading)await p.evaluate(pauseStorage,abort?'fail':'write');
    await send('첫 요청');
    if(reading){
      await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[0]?.offline);
      await p.goto('about:blank');
      await offline(false);
      await p.addInitScript(pauseStorage,mode);
      await open();
    }
    await p.waitForFunction(()=>window.resumeStorage);
    if(mode==='write')await p.locator('.msg-pending').getByText('저장 중…').waitFor();
    await send('두 번째');
    await input.fill('다음 초안');
    if(!reading)assert.deepEqual(await p.locator('.msg-pending .msg-body').allTextContents(),['첫 요청','두 번째']);
    if(reading)await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[0]?.entry.waiting);
    assert.equal(sent.length,0);
    if(mode==='offline'){
      const index=await p.evaluate(()=>JSON.parse(sessionStorage['ach-outbox-v1:']));
      assert.equal(index.length,2);
      assert.ok(index.every(row=>row.deliveryId && !row.text && !row.body));
    }
    if(reload)await p.reload();
    else await p.evaluate(()=>resumeStorage());
    if(mode==='offline')await offline(false);
    if(abort){
      await p.locator('[data-chat-send-note]').getByText(/첫 요청/).waitFor();
      assert.equal(sent.length,0);
      await p.locator('[data-chat-retry]').click();
      if(reload)await p.locator('dialog.hub-confirm button[value=ok]').click();
    }
    await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.deepEqual(sent.map(x=>x.text),['첫 요청','두 번째']);
    assert.ok(sent.every(x=>x.id==='2'&&x.deliveryId&&x.expectedStartedAt===123));
    assert.notEqual(sent[0].deliveryId,sent[1].deliveryId);
    assert.equal(await input.inputValue(),'다음 초안');
    console.log('PASS ordered chat and preserved draft during storage',mode);
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const mode of ['write','offline','fail','reload','read','read-fail'])await check(b,mode)}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
