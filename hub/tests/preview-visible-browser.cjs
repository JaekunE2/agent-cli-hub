'use strict';
const assert=require('node:assert/strict');
const service=require('./preview-screen-fixture')();
require('./preview-cards-fixture')(async(p,sockets)=>{
  const state=()=>p.evaluate(()=>{
    const view=document.querySelector('#view').getBoundingClientRect();
    const visible=[...document.querySelectorAll('#termsBody .card[data-term]')].filter(el=>{
      const r=el.getBoundingClientRect();
      return r.top<view.bottom&&r.bottom>view.top;
    }).map(el=>el.dataset.term).sort();
    return {visible,active:minis.map(m=>m.id).sort(),renderers:document.querySelectorAll('#termsBody .xterm').length};
  });
  const expectVisible=async()=>{
    await p.waitForFunction(()=>minis.length&&minis.every(m=>m.ws.readyState===1));
    const {visible,active,renderers}=await state();
    assert.deepEqual(active,visible);
    assert.equal(renderers,0);
    return visible;
  };
  const first=await expectVisible();
  const last=p.locator('#termsBody .card').last();
  await last.evaluate(el=>el.scrollIntoView({block:'end',behavior:'smooth'}));
  await last.locator('.mini-output').filter({hasText:'Ready 1'}).waitFor();
  const bottom=await expectVisible();
  assert.ok(bottom.includes('1'));
  assert.ok(service.opened.length<20);
  const hide=v=>p.evaluate(value=>{
    Object.defineProperty(document,'hidden',{configurable:true,value});
    document.dispatchEvent(new Event('visibilitychange'));
  },v);
  await hide(true);
  assert.equal((await state()).active.length,0);
  for(let i=0;i<60 && service.closed.length<service.opened.length;i++)await p.waitForTimeout(30);
  assert.equal(service.opened.length,service.closed.length);
  assert.ok(sockets.every(ws=>ws.isClosed()));
  await hide(false);
  await expectVisible();
  await p.setViewportSize({width:1240,height:830});
  await p.waitForFunction(()=>minis.length&&minis.every(m=>m.term?.element?.isConnected));
  await p.setViewportSize({width:390,height:830});
  await p.waitForFunction(()=>minis.length&&minis.every(m=>!m.term));
  await p.locator('[data-tview-mode="list"]').click();
  assert.equal(await p.evaluate(()=>minis.length+themedTerminals.size),0);
  console.log('PASS visible only, blur, restore, desktop/mobile and list',first.length,bottom.length);
},390,40,service.upgrade).catch(e=>{console.error(e);process.exitCode=1});
