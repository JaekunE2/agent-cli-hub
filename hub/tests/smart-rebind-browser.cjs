'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const {app}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
   const p=await b.newPage({viewport:{width:375,height:800},isMobile:true,hasTouch:true});
   p.setDefaultTimeout(6000);
   const first='aaaaaaaa-bbbb-cccc-dddd-000000000002';
   const term={id:'2',agent:'codex',exited:null,startedAt:1234,title:'demo',sessionId:first};
   const queries=[],errors=[];
   let delay,missing=false;
   p.on('pageerror',err=>errors.push(err.message));
   await p.route('**/api/overview*',r=>r.fulfill({json:{terms:missing?[]:[term]}}));
   await p.route('**/api/chat-progress?*',async r=>{
     const q=Object.fromEntries(new URL(r.request().url()).searchParams);
     queries.push(q);
     const key=term.sessionId,percent=first===key?28:63;
     const wrong=missing || q.sessionId&&q.sessionId!==key || Number(q.startedAt)!==term.startedAt;
     if(key===first)await delay;
     return r.fulfill({json:wrong?{available:false,enabled:false}:{available:true,enabled:true,key,currentId:key,recent:[{
       requestId:key,agent:'codex',channel:'terminal',startedAt:Date.now()-30000,status:'running',percent,history:[],message:'test'
     }]}});
   });
   await p.goto(app.url+'/?open=t:2&tab=chat');
   const sync=()=>p.evaluate(()=>refreshOverview());
   const progress=n=>p.locator('.smart-meter[aria-valuenow="'+n+'"]').waitFor();
   await progress(28);
   const input=p.locator('[data-chat-prompt]:visible').first();
   await input.fill('draft');
   missing=true;
   await sync();
   await p.evaluate(()=>ChatProgress.refresh());
   await p.locator('.chat-progress-host[data-status=reconnecting]').waitFor();
   await progress(28);
   missing=false;
   await sync();
   await p.locator('.chat-progress-host[data-status=running]').waitFor();
   assert.equal(await input.inputValue(),'draft');
   let release;
   delay=new Promise(done=>release=done);
   const pending=p.waitForRequest('**/api/chat-progress?*');
   await p.evaluate(()=>{void ChatProgress.refresh()});
   await pending;
   term.sessionId=first.slice(0,-1)+'1';
   await sync();
   await progress(63);
   release();
   await p.evaluate(()=>ChatProgress.refresh());
   await progress(63);
   assert.equal(queries.at(-1).sessionId,term.sessionId);
   assert.equal(await input.inputValue(),'');
   await input.fill('second');
   term.startedAt++;
   await sync();
   await progress(63);
   assert.equal(Number(queries.at(-1).startedAt),term.startedAt);
   assert.equal(await input.inputValue(),'second');
   term.sessionId=first;
   await sync();
   await progress(28);
   assert.equal(await input.inputValue(),'draft');
   assert.equal(await p.locator('.chat-progress-host').count(),1);
   assert.equal(await p.locator('.smart-switch').count(),1);
   assert.deepEqual(errors,[]);
   console.log('PASS SMART follows rebound session and terminal generation with isolated drafts');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
