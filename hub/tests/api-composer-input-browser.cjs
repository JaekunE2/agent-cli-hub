'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(4500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  for(const kind of ['gemini','structured']){
   const id=kind+'-draft';
   const chat={id,model:'demo',account:'demo',cwd:'D:\\demo',agent:'codex',revision:1,status:'working',messages:[]};
   await p.route('**/api/'+kind+'-chat*',r=>{
    const req=r.request();
    if(req.method()==='POST'||req.url().includes('wait='))return;
    return r.fulfill({json:r.request().url().includes('account=')?{models:[]}:chat});
   });
   if(kind==='gemini')await p.goto(app.url);
   await p.evaluate(sel=>select(sel),{kind,id});
   const input=p.locator('.chat-reply-in textarea');
   await input.fill('첫 글자');
   if(kind==='gemini'){
    await input.press('Enter');
    await p.locator('.msg-pending').waitFor();
    await input.fill('두 번째');
   }
   const out=await input.evaluate(el=>{
    const send=el.form.querySelector('.chat-send-btn');
    const apply=document.querySelector('#gemini-cli-settings button');
    const observer=new MutationObserver(()=>{});
    observer.observe(send,{attributes:true,attributeFilter:['disabled']});
    if(apply)observer.observe(apply,{childList:true,subtree:true,characterData:true});
    const before=apply?.textContent;
    const type=value=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))};
    for(let i=0;i<30;i++)type(el.value+'가');
    const updates=observer.takeRecords().length;
    observer.disconnect();
    const ready=!send.disabled;
    type('');
    return {updates,ready,disabled:send.disabled,before,after:apply?.textContent};
   });
   assert.equal(out.updates,0,kind);
   assert.ok(!out.ready && out.disabled);
   if(kind==='gemini'){
    assert.equal(out.before,'CLI로 전환하고 전송');
    assert.equal(out.after,'CLI로 이어가기');
   }
   console.log('PASS typing during '+kind+' reply');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
