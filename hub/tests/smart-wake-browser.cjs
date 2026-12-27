'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    const key='aaaaaaaa-bbbb-cccc-dddd-000000000002';
    let reads=0, current={available:true,enabled:false,key,updatedAt:0,recent:[]};
    await p.route('**/api/chat-progress?*',r=>{
      reads++;
      return r.fulfill({json:current});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const toggle=p.locator('.smart-switch:not([data-unavailable])');
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute('aria-checked'),'false');
    const background=()=>p.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const resume=()=>p.evaluate(()=>{
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
      window.dispatchEvent(new Event('online'));
    });
    await background();
    const first=reads;
    current={...current,enabled:true,updatedAt:1,currentId:'new',
      recent:[{requestId:'new',agent:'codex',status:'running',startedAt:Date.now(),history:[],message:'Testing',percent:42}]};
    await resume();
    await p.locator('.smart-meter[aria-valuenow="42"]').waitFor({timeout:1800});
    assert.equal(reads-first,1);
    await background();
    current={available:true,enabled:false,key,updatedAt:0,recent:[]};
    await resume();
    await p.locator('.smart-switch[aria-checked="false"]').waitFor();
    assert.equal(reads-first,2);
    await p.evaluate(()=>{
      ChatProgress.reset();
      window.stopHint=ChatProgress.watch({termId:'1'},data=>{window.hintState=data.enabled});
    });
    await p.waitForFunction(()=>window.hintState===false);
    await background();
    current={...current,enabled:true,updatedAt:2};
    await resume();
    await p.waitForFunction(()=>window.hintState===true);
    await p.evaluate(()=>window.stopHint());
    await background();
    await resume();
    await p.waitForTimeout(180);
    assert.equal(reads-first,4);
    console.log('PASS SMART reconciles changes when a sleeping tab did not receive an event');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
