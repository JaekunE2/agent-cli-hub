'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:360,height:780}});
  p.setDefaultTimeout(5000);
  let writes=0,health=0;
  await p.route('**/api/term/chat-queue**',r=>{
    if(r.request().method()!=='GET')writes++;
    return r.fulfill({json:{live:true,items:[{id:'123',state:'uncertain',text:'Hello'}]}});
  });
  await p.route('**/api/term/send-trace?*',r=>r.fulfill({json:{rows:[{at:1,steps:[{step:'received'},{step:'blocked'}]}]}}));
  await p.route('**/api/smart/health?*',r=>{health++;return r.fulfill({json:{running:'1.0.8'}})});
  await p.goto(app.url);await p.waitForFunction(()=>booted);
  await p.evaluate(()=>{
    const v=document.querySelector('#view');
    v.innerHTML='<div id="queue"></div><div id="report"><div data-health></div></div>';
    mountChatQueue(v.querySelector('#queue'))({id:'51',queuedChatCount:1,queuedChatState:'uncertain'});
    smartDiagnose(v.querySelector('#report'),null,'',null);
  });
  await p.getByText('지연 측정',{exact:true}).click();
  await p.getByText(/화면 두 프레임/).waitFor();
  assert.equal(health,2);
  await p.locator('#queue [data-chat-queue]').click();
  await p.locator('[data-queue-action=trace]').click();
  await p.locator('[data-delivery-steps]').getByText(/Hub 접수 → 전달 확인 필요/).waitFor();
  assert.equal(writes,0);
  console.log('PASS queue diagnosis without resending and on-demand latency');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
