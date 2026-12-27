'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  let feed,input=1,fail=false,opens=0;
  const errors=[];
  app.ws.on('connection',(s,r)=>{
    if(!new URL(r.url,app.url).searchParams.has('answer'))return;
    feed=s;
    opens++;
    s.send(JSON.stringify({type:'answer',at:2,text:'first'}));
  });
  try{
    const p=await b.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{
      window.WebSocket=class extends WebSocket{
        constructor(...args){super(...args);if(new URL(this.url).searchParams.has('answer'))window.feed=this}
      };
    });
    await p.route('**/api/term/read?*',r=>fail?r.fulfill({status:503,json:{error:'fixture'}}):r.fulfill({json:{
      ok:true,startedAt:1000,answerStream:true,lastInputAt:input,status:'busy',turnActive:true,lines:['Working']
    }}));
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const node=p.locator('[data-answer-stream]');
    const poll=()=>p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    await node.waitFor();
    const first=await node.elementHandle();
    input=2;
    await poll();
    fail=true;
    await poll();
    assert.ok(await first.evaluate(e=>e.isConnected));
    feed.send(JSON.stringify({type:'answer',at:2,offset:5,delta:'!'}));
    await node.filter({hasText:'first!'}).waitFor();
    const mutations=await node.evaluate(async el=>{
      const records=[];
      const observer=new MutationObserver(rows=>records.push(...rows));
      observer.observe(el,{characterData:true,subtree:true,childList:true});
      for(let i=0;i<60;i++)window.feed.dispatchEvent(new MessageEvent('message',{
        data:JSON.stringify({type:'answer',at:2,offset:i+6,delta:'가'})
      }));
      await new Promise(requestAnimationFrame);
      observer.disconnect();
      return records.length;
    });
    assert.equal(mutations,1);
    assert.equal(await node.textContent(),'first!'+'가'.repeat(60));
    fail=false;
    await poll();
    assert.equal(opens,1);
    input=3;
    await poll();
    assert.equal(await node.count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS early answer, 503 recovery and batched deltas');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
