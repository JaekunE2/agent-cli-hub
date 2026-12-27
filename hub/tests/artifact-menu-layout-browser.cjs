'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const {app}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
  const p=await b.newPage({viewport:{width:680,height:265},isMobile:true,hasTouch:true});
  const errors=[],writes=[];
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/term/send',r=>{
    writes.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true}});
  });
  await p.goto(app.url+'/?open=t:2&tab=chat');
  await p.locator('[data-chat-prompt]:visible').first().waitFor();
  await p.evaluate(()=>{
    const origin=document.body.appendChild(document.createElement('button'));
    origin.textContent='열기';origin.id='anchor';
    origin.style='position:fixed;inset:12px auto auto 10px;z-index:100';
    origin.onclick=()=>openArtifactContextMenu(24,66,Array.from({length:12},(_,i)=>({
       label:'선택 '+i,action:()=>window.picked=i
    })),document.body,origin);
  });
  const menu=p.locator('.art-ctx-menu');
  await p.locator('#anchor').click();
  const sizes=await menu.evaluate(el=>[el.getBoundingClientRect().bottom,innerHeight,el.scrollHeight,el.clientHeight]);
  await p.locator('.chat-scroll').evaluate(el=>el.dispatchEvent(new Event('scroll')));
  const retained=!!(await menu.count());
  console.log({sizes,retained});
  assert.ok(retained);
  assert.ok(sizes[0]<=sizes[1]&&sizes[2]>sizes[3]);
  await menu.getByText('선택 11',{exact:true}).click();
  assert.equal(await p.evaluate(()=>window.picked),11);
  await p.locator('#anchor').click();
  await p.keyboard.press('ArrowDown');
  assert.equal(await p.evaluate(()=>document.activeElement?.dataset.ctxIdx),'1');
  await p.keyboard.press('Escape');
  assert.equal(await menu.count(),0);
  assert.equal(await p.evaluate(()=>document.activeElement?.id),'anchor');
  console.log('PASS background scroll, short viewport, keyboard focus');
  assert.deepEqual(errors,[]);
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
