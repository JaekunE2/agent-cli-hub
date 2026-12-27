'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
   const p=await browser.newPage();
   p.setDefaultTimeout(8000);
   const writes=[],errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/api/term/send',async r=>{
     const {id,text,cooperate}=r.request().postDataJSON();
     writes.push([id,text,cooperate]);
     await r.fulfill({json:{ok:true}});
   });
   await p.goto(app.url);
   await p.waitForFunction(()=>booted&&state.terms.length);
   await p.evaluate(()=>{
     select({kind:'term',id:'2'},'chat',true);
     chatPipelineLocks.set('term:2',{kind:'after-submitting'});
     window.dispatchEvent(new Event('hub:pipeline-change'));
   });
   const input=p.locator('[data-chat-prompt]:visible').first();
   await p.locator('[data-cooperate]').first().selectOption('agy');
   await input.fill('first');
   await input.press('Enter');
   await input.fill('second');
   await input.press('Enter');
   await p.waitForFunction(()=>chatPipelineQueues.get('term:2')?.length===2);
   assert.equal(writes.length,0);
   await p.evaluate(()=>select({kind:'home'}));
   await p.waitForFunction(()=>!document.querySelector('[data-chat-prompt]'));
   await p.evaluate(()=>{
     chatPipelineLocks.delete('term:2');
     window.dispatchEvent(new Event('hub:pipeline-change'));
     select({kind:'term',id:'2'},'chat',true);
   });
   await p.waitForFunction(()=>!chatPipelineQueues.get('term:2')?.length&&!chatOutboxes.size);
   await input.fill('다음 초안');
   assert.deepEqual(writes,[['2','first','agy'],['2','second',undefined]]);
   assert.deepEqual(errors,[]);
   console.log('PASS return to released pipeline queue, ordered exactly once');
 }finally{await browser.close();await app.close()}
})()
