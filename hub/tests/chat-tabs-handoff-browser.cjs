'use strict';
const assert=require('node:assert/strict');
const input=p=>p.locator('[data-chat-prompt]:visible').first();
async function check(mode){
  const {open,release,incoming,errors,close}=await require('./chat-held-fixture')();
  try{
    const a=await open(true),b=await open();
    await input(b).waitFor();
    const send=async(p,text)=>{await input(p).fill(text);await input(p).press('Enter')};
    const pause=()=>a.evaluate(()=>{
      window.ChatProgress.ready=()=>new Promise(resolve=>window.resumeLocal=resolve);
    });
    const queued=mode==='initial'?[]:mode==='closed'?Array.from({length:6},(_,i)=>'B'+i):['B'];
    const first=a.waitForRequest('**/api/term/send');
    if(mode==='initial')await pause();
    await send(a,'A');
    if(mode!=='initial'){
      await first;
      await pause();
      for (const text of queued) await send(a,text);
    }
    await a.waitForFunction(()=>window.resumeLocal&&!chatOutboxes.get('term:2')?.at(-1)?.entry.saving);
    await send(b,'C');
    await b.waitForFunction(n=>chatOutboxes.get('term:2')?.length===n,queued.length+2);
    if(mode==='initial'){
      await b.waitForTimeout(620);
      assert.equal(incoming.length,0);
      await a.evaluate(()=>resumeLocal());
      await first;
    }
    release();
    await b.locator('[data-chat-send-note]').getByText(/held test/).waitFor();
    if(mode==='closed')await a.goto('about:blank');
    const start=Date.now();
    await b.locator('[data-chat-dismiss]').click();
    if(mode==='queued'){
      await a.waitForFunction(()=>chatSendRecovery.get('term:2')?.sending);
      await b.waitForTimeout(620);
      assert.deepEqual(incoming.map(x=>x.text),['A']);
      await a.evaluate(()=>resumeLocal());
    }
    await b.waitForFunction(()=>!chatSendRecovery.size&&!chatOutboxes.size);
    assert.deepEqual(incoming.map(x=>x.text),['A',...queued,'C']);
    if(mode!=='closed')assert.ok(incoming.every(x=>x.clearDraft===true));
    assert.deepEqual(errors,[]);
    console.log('PASS original prepared request or recovery after departure',mode,Date.now()-start,'ms');
  }finally{await close()}
}
(async()=>{
  for(const mode of ['initial','queued','closed'])await check(mode);
})().catch(e=>{console.error(e);process.exitCode=1});
