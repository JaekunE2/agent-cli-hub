'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const test=require('./chat-storage-fixture');
(async()=>{
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
  for(const mode of ['writefail','write'])await test(b,async({p,sent,open,send,pauseStorage})=>{
    await p.context().setOffline(true);
    await p.evaluate(pauseStorage,mode);
    await send('저장 검증');
    await p.waitForFunction(()=>window.resumeStorage);
    const pending=p.locator('.msg-pending');
    await pending.getByText('저장 중…').first().waitFor();
    assert.doesNotMatch(await pending.innerText(),/연결 후 자동 전송/);
    if(mode==='write'){
      await p.evaluate(()=>resumeStorage());
      await pending.getByText('연결 후 자동 전송').first().waitFor();
    }
    await p.goto('about:blank');
    await p.context().setOffline(false);
    await Promise.all([open(),mode==='write' && p.waitForResponse('**/api/term/send')]);
    if(mode==='writefail'){
      await p.locator('[data-chat-send-note]').filter({hasText:'저장 중 화면이 닫혔습니다'}).waitFor();
      assert.equal(sent.length,0);
      await p.locator('[data-chat-dismiss]').click();
    }else{
      await p.waitForFunction(()=>booted&&!chatOutboxes.size&&!chatSendRecovery.size);
      assert.deepEqual(sent.map(d=>d.text),['저장 검증']);
    }
    console.log('PASS offline save',mode);
  });
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
