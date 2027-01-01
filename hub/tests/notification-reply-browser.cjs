'use strict';
const a=require('node:assert/strict'),run=require('./phase-fixture.cjs');
const setup=require('./notification-reply-fixture.cjs');
run(()=>{},async({open})=>{
  const message=await require('./notification-reply-worker.cjs')();
  for(const width of [1280,390]){
    const d={sent:0,until:null};
    const p=await open(width,page=>setup(page,d));
    const key=k=>p.keyboard.press(k),replies=p.locator('[data-push=replies]');
    const fits=async()=>a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      [...document.querySelectorAll('.drw-panel')].every(e=>e.scrollWidth<=e.clientWidth+1)));
    const ok=async()=>{await p.waitForSelector('.hub-confirm[open]');await key('Tab');await key('Enter')};
    await p.evaluate(setup.install);
    await replies.waitFor();await fits();
    await replies.focus();await key('Enter');
    await p.waitForSelector('.hub-confirm[open]');await key('Escape');
    a.equal(d.until,null);
    await replies.click();await ok();
    await replies.filter({hasText:'철회'}).waitFor();
    await replies.click();
    await replies.filter({hasText:'1시간'}).waitFor();
    a.equal(d.until,null);
    await replies.click();await ok();
    await replies.filter({hasText:'철회'}).waitFor();await key('Escape');
    await p.evaluate(m=>{
      clickNotice(m,false);
      window.HUB_RELAY_READONLY=true;clickNotice(m);window.HUB_RELAY_READONLY=false;
      clickNotice({...m,replyUntil:1});
    },message);
    a.equal(await p.locator('[data-push=compose]').count(),0);
    await p.evaluate(m=>clickNotice(m),message);
    const input=p.locator('[data-push=compose]'),send=p.locator('[data-push=send]');
    await input.waitFor();await fits();
    await input.fill('한 번만');await key('ArrowLeft');await key('Tab');
    a.ok(await send.evaluate(el=>el.matches(':focus-visible')));
    await key('Enter');await p.waitForSelector('.hub-confirm[open]');await key('Escape');
    a.equal(d.sent,0);
    await send.click();await ok();
    await p.getByText('답장을 보냈습니다.').waitFor();
    a.ok(await send.isDisabled());a.equal(d.sent,1);
    await key('Escape');
    a.equal(await input.count(),0);
    console.log('PASS push opt-in, revoke, blocked, confirmed once, keyboard',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
