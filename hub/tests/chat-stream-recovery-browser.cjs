'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const held=Promise.withResolvers(),sockets=[],errors=[];
  let reads=0,status=0;
  app.ws.on('connection',(ws,r)=>{
    if(!new URL(r.url,app.url).searchParams.has('answer'))return;
    sockets.push(ws);
    ws.send(JSON.stringify({type:'answer',at:2,text:['','첫 문장','첫 문장 다음 문장','다시 연결됨'][sockets.length]}));
  });
  try{
    const p=await b.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(4000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>window.HUB_RELAY=true);
    data.messages.push({role:'user',text:'질문',ts:new Date().toISOString()});
    await p.route('**/api/term/read?*',r=>{
      status++;
      return r.fulfill({json:{ok:true,startedAt:1000,status:'busy',lastInputAt:2,
        answerStream:true,turnActive:true,lines:['Working']}});
    });
    await p.route('**/api/transcript?*',async r=>{
      reads++;
      await held.promise;
      await r.continue();
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const answer=p.locator('[data-answer-stream]');
    await answer.filter({hasText:'첫 문장'}).waitFor();
    const first=await answer.elementHandle();
    const draft=p.locator('[data-chat-prompt]:visible').first();
    await draft.fill('다음 질문');
    sockets[0].close();
    await answer.filter({hasText:'다음 문장'}).waitFor({timeout:2300});
    assert.deepEqual([reads,status,sockets.length],[1,1,2]);
    assert.ok(await first.evaluate(el=>el.isConnected));
    held.resolve();
    await p.locator('#chatMsgsHost .msg').first().waitFor();
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const gap=await p.locator('.chat-scroll').evaluate(v=>v.scrollHeight-v.clientHeight-v.scrollTop);
    assert.ok(gap<3,'live reply moved offscreen by '+gap);
    assert.equal(await draft.inputValue(),'다음 질문');
    assert.equal(await answer.textContent(),'첫 문장 다음 문장');
    await p.context().setOffline(true);
    sockets[1].close();
    await p.waitForTimeout(400);
    assert.equal(sockets.length,2);
    await p.context().setOffline(false);
    await answer.filter({hasText:'다시 연결됨'}).waitFor({timeout:2400});
    assert.equal(sockets.length,3);
    assert.equal(await draft.inputValue(),'다음 질문');
    assert.deepEqual(errors,[]);
    console.log('PASS stream before history, socket + offline recovery, draft and viewport preserved');
  }finally{held.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
