'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const history=require('./chat-account-fixture');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const mode of ['resume','term','files','missing','cancel','navigation']){
   const c=await history(app,b,mode==='term'?390:1280);
   const {p,sid,acc,permit,launches,sends,errors}=c;
   c.opening=Promise.withResolvers();
   c.missing=mode==='missing';
   if(mode==='cancel'){
    await p.evaluate(()=>document.querySelector('[data-chat-settings]').click());
    permit.resolve();
    await p.waitForFunction(()=>document.querySelector('[data-chat-acc]')?.value==='chosen');
    const panel=p.locator('[data-chat-me]');
    for(const width of [1280,768,390]){
     await p.setViewportSize({width,height:844});
     assert.ok(await panel.evaluate(e=>e.clientWidth===e.scrollWidth &&
       [...e.querySelectorAll('select')].filter(s=>s.offsetWidth).every(s=>s.offsetWidth>=96 && s.offsetHeight<=44)));
    }
    await acc.focus();await p.keyboard.press('Escape');
    await panel.waitFor({state:'hidden'});
    assert.equal(await p.getAttribute('[data-chat-settings]','aria-expanded'),'false');
    assert.equal(await acc.inputValue(),'chosen');
    assert.match(await p.textContent('[data-chat-saved]'),/Demo/);
    assert.deepEqual([launches,sends,errors],[[],[],[]]);
    console.log('PASS cancel after lookup');
    await p.close();
    continue;
   }
   if(mode==='files')await p.evaluate(()=>{select(state.sel,'files')});
   await p.evaluate(mode=>{
    const btn=document.querySelector(mode==='term'?'[data-dock-toggle=term]':'#btnResume');
    btn.click();
    document.querySelector('#btnResume').click();
   },mode);
   assert.equal(launches.length,0);
   permit.resolve();
   if(c.missing){
    await p.locator('[data-chat-me]:visible').waitFor();
    assert.equal(launches.length,0);
    assert.equal(await acc.inputValue(),'');
   }else{
    await p.waitForFunction(()=>document.querySelector('#btnResume')?.disabled);
    await p.evaluate(()=>document.querySelector('[data-dock-toggle=term]').click());
    await p.waitForFunction(()=>historyLaunches.size===1);
    await Promise.race([c.started.promise,p.waitForTimeout(1500)]);
    assert.equal(launches.length,1);
    if(mode==='navigation')await p.evaluate(()=>select({kind:'home'}));
    c.opening.resolve();
    await p.waitForFunction(()=>!historyLaunches.size);
    assert.deepEqual(launches.map(l=>[l.resume,l.account,l.model]),[[sid,'chosen','demo-model']]);
    assert.equal(await p.evaluate(()=>state.sel.kind),mode==='navigation'?'home':'term');
   }
   assert.deepEqual([sends,errors],[[],[]]);
   console.log('PASS resume',mode);
   await p.close();
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
