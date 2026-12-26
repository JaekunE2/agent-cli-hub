'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const errors=[],reads=[];
  const connected=Promise.withResolvers();
  app.ws.on('connection',(ws,r)=>{
    if(new URL(r.url,app.url).searchParams.has('answer'))connected.resolve(ws);
  });
  try{
    const p=await b.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(4500);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>window.HUB_RELAY=true);
    await p.route('**/api/term/read?*',r=>{
      reads.push(new URL(r.request().url()).searchParams.get('id'));
      return r.fulfill({json:{ok:true,startedAt:1000,answerStream:true,lastInputAt:1,
        status:'idle',turnActive:false,lines:[]}});
    });
    data.messages.splice(0,Infinity,{role:'user',text:'질문',ts:new Date().toISOString()});
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const pill=p.locator('.chat-working-pill'),bubble=p.locator('.msg-live .msg-bubble');
    await pill.getByText('응답 대기 중').waitFor();
    assert.equal(await bubble.isVisible(),false);
    const timeout=require('node:timers/promises').setTimeout(4500,null,{ref:false});
    const stream=await Promise.race([connected.promise,timeout]);
    assert.ok(stream);
    stream.send(JSON.stringify({type:'answer',at:1,text:'첫 글자'}));
    await bubble.getByText('첫 글자').waitFor();
    assert.equal(await pill.textContent(),'응답 중');
    await p.evaluate(()=>{
      const el=document.querySelector('.chat-scroll');
      el._liveChatHints=[{termId:'1',deliveryTarget:{id:'1',startedAt:999}}];
      return el._triggerPoll();
    });
    assert.deepEqual([...new Set(reads)],['2']);
    assert.ok(await bubble.getByText('첫 글자').isVisible());
    stream.send(JSON.stringify({type:'answer',at:1,text:''}));
    await pill.getByText('응답 대기 중').waitFor();
    assert.equal(await bubble.isVisible(),false);
    assert.deepEqual(errors,[]);
    console.log('PASS first streamed words before busy status and stale delivery isolation');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
