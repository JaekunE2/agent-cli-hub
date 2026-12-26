'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const sid='aaaaaaaa-bbbb-cccc-dddd-000000000002';
  const errors=[],sockets=[];
  app.ws.on('connection',(ws,r)=>{
    if(!new URL(r.url,app.url).searchParams.has('answer'))return;
    sockets.push(ws);
    ws.send(JSON.stringify({type:'answer',at:2,text:'live preview'}));
  });
  try{
    const p=await b.newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>errors.push(e.message));
    let info={sessionId:sid.slice(0,-1)+'1'};
    await p.route('**/api/term/read?*',r=>{
      if(new URL(r.request().url()).searchParams.get('id')!=='2')return r.continue();
      return r.fulfill({json:{id:'2',ok:true,startedAt:1000,sessionId:sid,answerStream:true,
        status:'busy',turnActive:true,lines:[info?'other output':'current output'],...info}});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const poll=()=>p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    const answer=p.locator('[data-answer-stream]');
    await p.locator('#chatMsgsHost .msg').first().waitFor();
    for(const value of [info,{startedAt:2000},{id:'9'}]){
      info=value;
      await poll();
      assert.doesNotMatch(await p.locator('#chatLiveHost').textContent(),/other output|live preview/);
    }
    assert.equal(sockets.length,0);
    info=null;
    await poll();
    await answer.waitFor();
    sockets[0].close();
    await p.evaluate(()=>select({kind:'term',id:'1'},'chat'));
    await p.getByText('other',{exact:true}).waitFor();
    await p.waitForTimeout(600);
    assert.equal(sockets.length,1);
    assert.equal(await answer.count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS mismatched terminal, session and launch ignored, no retry after navigation');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
