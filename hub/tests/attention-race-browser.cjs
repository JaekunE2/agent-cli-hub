'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  let gate;
  try{
    const p=await b.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    const t={id:'1',agent:'codex',status:'idle',exited:null,sessionId:'original',startedAt:1,
      lastInputAt:2,turnEndedAt:3,seenAt:4,unreadDone:false,manualUnread:false};
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t],features:{manualUnread:true}}}));
    await p.goto(app.url);
    await p.waitForFunction(()=>booted&&state.terms.length===1);
    const status=()=>p.evaluate(()=>[state.unreadTerms.has('1'),state.terms[0].manualUnread]);
    const race=async event=>{
      gate=Promise.withResolvers();
      const requested=p.waitForRequest('**/api/overview*');
      await p.route('**/api/overview*',async r=>{
        await gate.promise;
        await r.fulfill({json:{terms:[t],features:{manualUnread:true}}});
      },{times:1});
      await p.evaluate(()=>{window.late=refreshOverview()});
      await requested;
      await p.evaluate(e=>receiveTermSeen(e),event);
      const first=await status();
      gate.resolve();
      await p.evaluate(()=>window.late);
      return [first,await status()];
    };
    const target={id:'1',startedAt:1,sessionId:'original'};
    const unread=await race({...target,manual:3});
    t.manualUnread=t.unreadDone=true;
    await p.evaluate(()=>refreshOverview());
    const read=await race({...target,at:4});
    await p.evaluate(()=>refreshOverview());
    await p.evaluate(()=>receiveTermSeen({id:'1',sessionId:'older',startedAt:0,at:7}));
    const replaced=await status();
    assert.deepEqual({unread,read,replaced},{unread:[[true,true],[true,true]],read:[[false,false],[false,false]],replaced:[true,true]});
    console.log('PASS stale snapshots and a replaced terminal cannot change completion reads');
  }finally{gate?.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
