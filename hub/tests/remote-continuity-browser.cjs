'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    data.messages.splice(0,Infinity,...Array.from({length:120},(_,i)=>({role:'assistant',text:'행 '+i+' **예시**\n'.repeat(8)})));
    const p=await browser.newPage({viewport:{width:390,height:780}});
    p.setDefaultTimeout(5500);
    await p.addInitScript(()=>window.HUB_RELAY=true);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await p.locator('[data-gi="119"]').waitFor();
    const rows=p.locator('#chatMsgsHost > .msg[data-gi]');
    assert.equal(await rows.count(),40);
    await p.locator('[data-load-older]').evaluate(el=>el.click());
    await p.locator('[data-gi="0"]').waitFor({state:'attached'});
    assert.equal(await rows.count(),120);
    await p.waitForFunction(()=>document.querySelectorAll('[data-parked]').length>50);
    const count=await p.locator('[data-parked]').count();
    const row=p.locator('[data-gi="44"]');
    await row.evaluate(el=>el.scrollIntoView({block:'center'}));
    await row.locator('.msg-bubble b').first().waitFor();
    assert.match(await row.innerText(),/행 44/);
    const input=p.locator('[data-chat-prompt]:visible').first();
    await p.context().setOffline(true);
    await p.locator('[data-chat-recovering]').getByText(/오프라인/).waitFor();
    await input.fill('작성 중');
    await p.evaluate(()=>select({kind:'term',id:'1'},'chat'));
    await p.getByText('오프라인입니다. 연결되면 이 대화를 불러옵니다.').waitFor();
    await p.evaluate(()=>select({kind:'term',id:'2'},'chat'));
    await row.locator('.msg-bubble b').first().waitFor();
    assert.equal(await input.inputValue(),'작성 중');
    data.messages.push({role:'assistant',text:'재연결 수신'});
    data.rev++;
    await p.context().setOffline(false);
    await p.waitForFunction(()=>document.querySelector('.chat-scroll')._chatTranscriptEnd===121);
    assert.match(await row.innerText(),/행 44/);
    await p.locator('.chat-bottom-float button').click();
    await p.getByText('재연결 수신',{exact:true}).first().waitFor({state:'attached'});
    assert.equal(await input.inputValue(),'작성 중');
    assert.deepEqual(await p.evaluate(()=>{
      const sample=ms=>{for(let i=0;i<18;i++)hubReadPace.observe(ms);return hubReadPace.delay(2000)};
      return [sample(40),sample(2000),sample(30)];
    }),[2000,4000,2000]);
    const diagnostics=await p.evaluate(async()=>{
      hubReadPace.connection(false);
      await new Promise(resolve=>setTimeout(resolve,20));
      hubReadPace.connection(true);
      return hubReadPace.diagnosis().detail;
    });
    assert.match(diagnostics,/허브 복구 \d+ ms/);
    assert.match(diagnostics,/조회 응답 \d+건 · 본문 [\d.]+ KiB/);
    assert.deepEqual(errors,[]);
    console.log('PASS mobile virtualized answers',count,'draft, offline navigation, reconnect and adaptive polling');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
