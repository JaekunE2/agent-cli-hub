'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(4400);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const chat={id:'gemini-timed-out',account:'demo',cwd:'D:\\demo',model:'demo',messages:[]};
  let posts=0;
  await p.route('**/api/gemini-chat*',r=>{
    if(r.request().method()==='POST'){posts++;return}
    return r.fulfill({json:r.request().url().includes('account=')?{models:[]}:chat});
  });
  await p.goto(app.url);
  await p.evaluate(id=>select({kind:'gemini',id}),chat.id);
  const input=p.locator('.chat-reply-in textarea');
  await input.fill('pending');
  await p.evaluate(()=>{
   const timeout=AbortSignal.timeout.bind(AbortSignal);
   AbortSignal.timeout=ms=>{
    if(ms<=120000)return timeout(ms);
    window.limit=ms;
    window.clock=new AbortController();
    return clock.signal;
   };
  });
  const started=p.waitForRequest(r=>r.url().includes('gemini-chat')&&r.method()==='POST');
  await input.press('Enter');
  await started;
  assert.equal(await p.evaluate(()=>window.limit),150000);
  await input.fill('my next draft');
  await p.evaluate(()=>clock.abort(new DOMException('deadline','TimeoutError')));
  await p.getByText(/다시 보내기 전에 대화 기록/).waitFor();
  assert.equal(await input.inputValue(),'my next draft');
  assert.ok(await p.locator('.chat-send-btn').isEnabled());
  await input.fill('');
  await p.locator('[data-gemini-restore]').click();
  assert.equal(await input.inputValue(),'pending');
  await p.evaluate(()=>window.dispatchEvent(new Event('online')));
  assert.equal(posts,1);
  assert.deepEqual(errors,[]);
  console.log('PASS lost Gemini response unlocks composer with no retry');
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
