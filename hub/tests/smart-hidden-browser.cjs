'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const {app}=await require('./chat-session-fixture')();
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
  const errors=[];
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message));
  let enabled=false;
  const currentId='req',recent=[{requestId:currentId,percent:42,channel:'terminal',agent:'codex',
   status:'running',message:'test',history:[],startedAt:Date.now()-30000}];
  await p.route('**/api/chat-progress?*',r=>r.fulfill({json:{available:true,enabled,key:'test',recent,currentId}}));
  await p.goto(app.url+'/?open=t:1&tab=chat');
  await p.locator('.chat-scroll .chat[data-painted]').waitFor();
  await p.locator('.smart-switch:not([data-unavailable])').waitFor();
  const host=p.locator('.chat-progress-host');
  const sample=()=>host.evaluate(panel=>{
   const scroll=panel.parentElement.querySelector('.chat-scroll');
   const height=Object.getOwnPropertyDescriptor(Element.prototype,'clientHeight').get;
   let reads=0;
   Object.defineProperty(scroll,'clientHeight',{configurable:true,get(){reads++;return height.call(this)}});
   const observer=new MutationObserver(()=>{});
   observer.observe(panel,{attributes:true});
   for(let i=0;i<10;i++)ChatProgress.disconnect();
   delete scroll.clientHeight;
   const writes=observer.takeRecords().length;
   observer.disconnect();
   return {reads,writes};
  });
  await p.evaluate(()=>{
   window.unwatch=ChatProgress.watch({termId:'1',startedAt:1000},(data,offline)=>{
    window.testHint=[data.enabled,offline];
   });
  });
  const before=await sample();
  assert.deepEqual(await p.evaluate(()=>window.testHint),[false,true]);
  const change=async value=>{
   enabled=value;
   await p.evaluate(()=>ChatProgress.refresh());
   assert.equal(await host.isVisible(),value);
   assert.deepEqual(await p.evaluate(()=>window.testHint),[value,false]);
   if(value)await host.locator('.smart-meter[aria-valuenow="42"]').waitFor();
   assert.equal(await p.locator('.smart-switch').getAttribute('aria-checked'),String(value));
  };
  await change(true);
  await change(false);
  const after=await sample();
  console.log('inactive panel',before,after);
  assert.deepEqual(before,{reads:0,writes:0});
  assert.deepEqual(after,before);
  await change(true);
  await p.evaluate(()=>window.unwatch());
  assert.deepEqual(errors,[]);
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
