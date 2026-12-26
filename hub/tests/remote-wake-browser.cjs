'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(6000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{
      window.HUB_RELAY=true;
      // Keep the same event controls with standalone assets and the release bundle.
      Object.defineProperty(window,'startHubEvents',{set(){},get:()=>handlers=>{
        window.events=handlers;
        return ()=>state.transcriptEvents;
      }});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const received=()=>p.waitForFunction(n=>window.events?.ready &&
      document.querySelector('.chat-scroll')?._chatTranscriptEnd===n,data.messages.length);
    const append=text=>{data.messages.push({role:'assistant',text});data.rev++};
    await received();
    await p.evaluate(()=>{
      state.transcriptEvents=true;
      window.lost=0;
      const disconnect=ChatProgress.disconnect;
      ChatProgress.disconnect=()=>{lost++;disconnect()};
    });
    await p.waitForTimeout(450);
    const counts={'/api/transcript':0,'/api/term/read':0,'/api/overview':0};
    p.on('request',r=>{const k=new URL(r.url()).pathname;if(k in counts)counts[k]++});
    append('resume');
    await p.evaluate(()=>{
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));
      events.disconnected();
      events.ready({transcript:true});
    });
    await received();
    await p.waitForTimeout(280);
    assert.deepEqual(Object.values(counts),[1,1,1]);
    assert.equal(await p.evaluate(()=>lost),0);

    append('fallback');
    await p.evaluate(()=>{state.transcriptEvents=false;events.disconnected()});
    await received();
    await p.waitForFunction(()=>lost===1);
    append('reconnect');
    await p.evaluate(()=>events.ready({transcript:true}));
    await received();
    append('live');
    await p.evaluate(()=>events.transcript({sessionId:currentSessionId()}));
    await received();
    assert.deepEqual(errors,[]);
    console.log('PASS coalesced wake, slow reconnect, live output');
  } finally {await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
