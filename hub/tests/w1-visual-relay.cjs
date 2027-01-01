'use strict';
const a=require('node:assert/strict');
require('./phase-fixture.cjs')(()=>{},async({open})=>{
  for(const width of [1280,390]){
    const p=await open(width,async page=>{
      await page.route(url=>url.pathname==='/api/apps',r=>r.fulfill({json:{apps:[{id:'ai-relay',aiRelay:true}]}}));
      // Dot's service is restricted to the live port. Load its actual client with no relay account.
      await page.route(url=>url.pathname==='/api/dots/relay/status',r=>r.fulfill({json:{enabled:false}}));
      await page.route(url=>url.pathname==='/api/dots/app',r=>r.fulfill({path:'hub/public/dots-app.html'}));
    },width===390);
    await p.waitForFunction(()=>typeof window.assistantUnread==='function');
    const fab=p.locator('.df-fab'),badge=fab.locator('.pkf-n');
    const wave=()=>fab.evaluate(el=>getComputedStyle(el,'::after').animationName);
    const input=p.frameLocator('[data-df-frame]').locator('#msgInput');
    const close=p.locator('[data-df-close]');
    await fab.click();
    await input.waitFor();
    await close.click();
    for(const mode of ['no-preference','reduce']){
      await p.emulateMedia({reducedMotion:mode});
      a.equal(await wave(),'none');
      await p.evaluate(()=>document.querySelector('[data-df-frame]').contentWindow.onDotReply());
      await badge.waitFor();
      a.equal(await badge.textContent(),'1');
      a.match(await fab.getAttribute('aria-label'),/미확인 알림 1/);
      a.equal(await wave(),mode==='reduce'?'none':'assistant-alert-wave');
      if(mode==='no-preference'){
        const active=await fab.evaluate(el=>el.getAnimations({subtree:true}).find(a=>a.animationName==='assistant-alert-wave')?.playState);
        a.equal(active,'running');
        await p.waitForFunction(()=>{
          const style=getComputedStyle(document.querySelector('.df-fab'),'::after');
          return Number(style.opacity)<.87&&Number(style.opacity)>0&&new DOMMatrixReadOnly(style.transform).m11>1;
        });
      }
      await fab.click();
      await input.focus();
      await badge.waitFor({state:'hidden'});
      a.equal(await wave(),'none');
      await close.click();
      a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      console.log('PASS actual Dot reply, wave, acknowledgement',width,mode);
    }
  }
}).catch(e=>{console.error(e);process.exitCode=1});
