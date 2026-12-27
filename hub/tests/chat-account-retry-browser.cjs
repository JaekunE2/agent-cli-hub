'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const history=require('./chat-account-fixture');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const c=await history(app,b,390);
  const {p,field,permit,launches,sends,errors}=c;
  c.failure=true;
  await field.fill('retry me');
  await field.press('Enter');
  permit.resolve();
  await p.getByText('저장 계정을 확인하지 못했습니다. 연결 후 다시 시도하세요.',{exact:true}).waitFor();
  assert.equal(c.reads,2);
  assert.deepEqual([launches,sends],[[],[]]);
  assert.equal(await field.inputValue(),'retry me');
  assert.equal(await p.locator('[data-chat-me]').first().isVisible(),false);
  c.failure=false;
  await field.press('Enter');
  await p.waitForFunction(()=>document.querySelector('[data-chat-conn]')?.textContent.includes('유휴'));
  await p.locator('.toast-item.danger').waitFor({state:'detached',timeout:1200});
  assert.equal(c.reads,3);
  assert.deepEqual(launches.map(t=>t.account),['chosen']);
  assert.deepEqual(sends.map(t=>t.text),['retry me']);
  const changes=page=>page.evaluate(()=>{
   const observer=new MutationObserver(()=>{});
   for(const el of document.querySelectorAll('[data-chat-conn],[data-chat-apply],#btnResume,[data-history-origin]')){
    observer.observe(el,{attributes:true,childList:true,subtree:true,characterData:true});
   }
   const host=document.querySelector('.chat-comp-host');
   if(typeof host._syncWorkspaceState!=='function')throw Error('No composer');
   const pill=host.querySelector('[data-chat-conn]');
   pill.title='stale';
   host._syncWorkspaceState('D:/demo');
   if(pill.title==='stale')throw Error('History refresh did not run');
   observer.takeRecords();
   for(let i=0;i<10;i++)host._syncWorkspaceState('D:/demo');
   return observer.takeRecords().length;
  });
  assert.equal(await changes(p),0);
  assert.deepEqual(errors,[]);
  await p.close();
  const next=await history(app,b,1280);
  next.permit.resolve();
  await next.p.waitForFunction(()=>document.querySelector('[data-chat-acc]')?.value==='chosen');
  assert.equal(await changes(next.p),0);
  assert.deepEqual(next.errors,[]);
  console.log('PASS failure, retry, preserved draft and stable history controls');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
