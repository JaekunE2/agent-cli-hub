'use strict';
const a=require('node:assert/strict'),run=require('./phase-fixture.cjs');
const lan='http://192.168.1.12:7777/',tail='https://example.tail123.ts.net/';
const urls=[lan,tail],targets=urls.map(u=>u+'?t='+require('node:crypto').randomBytes(32).toString('hex'));
const qr='<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';
run(()=>{},async({open})=>{
  for(const width of [1280,390]){
    let data={nativeRemote:true,urls,targets,qr,qrIndex:1,validForSeconds:3};
    const p=await open(width,async p=>{
      await p.route('**/api/remote',r=>r.fulfill({json:data}));
      await p.route('**/api/remote/quick*',r=>r.fulfill({json:{state:'off'}}));
    });
    await p.evaluate(()=>{window.copyText=s=>{window.lastLink=s}});
    const drawer=async()=>{
      await p.evaluate(()=>openPhoneDrawer());
      a.ok(await p.locator('.drw-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    };
    await drawer();
    a.ok((await p.innerText('.hp-primary')).includes(new URL(tail).host));
    a.equal(await p.locator('.hp-details').evaluate(d=>d.open),false);
    await p.waitForFunction(()=>document.querySelector('.hp-qr img')?.naturalWidth>0);
    await p.focus('[data-hp-copy-best]');
    await p.keyboard.press('Enter');
    a.ok(await p.evaluate(t=>window.lastLink===t,targets[1]));
    await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    await p.click('[data-hp-copy-alt]');
    a.ok(await p.evaluate(t=>window.lastLink===t,targets[0]));
    await p.waitForSelector('[data-hp-copy-best]:disabled');
    a.equal(await p.locator('.hp-qr').count(),0);
    await p.keyboard.press('Escape');
    data={nativeRemote:true,urls:[tail],targets:[targets[0]],qr};
    await drawer();
    a.equal(await p.locator('[data-hp-copy-best]').count(),0);
    await p.waitForSelector('[data-hp-quick-slot] [data-toggle]');
    await p.keyboard.press('Escape');
    a.equal(await p.locator('.drw-backdrop').count(),0);
    await require('./phone-fallback.cjs')(p,next=>{data=next;return drawer()},lan,targets[0],qr);
    console.log('PASS phone links, keyboard, expiry and no valid address',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
