'use strict';
const a=require('node:assert/strict');
require('./phase-fixture.cjs')(()=>{},async({open})=>{
  for(const w of [1280,390]){
    const page=await open(w), key=k=>page.keyboard.press(k);
    const custom='[data-sc-customize]',record='[data-sc-record="cmdPalette"]';
    const current=()=>page.evaluate(()=>HUB_SHORTCUTS.getChord('cmdPalette'));
    const saved=()=>page.waitForResponse(r=>r.url().endsWith('/api/ui-prefs')&&r.request().method()==='POST'&&r.ok());
    const edit=async()=>{
      if(w===390 && !await page.evaluate(()=>hubSidebarVisible())) await page.click('#btnMenu');
      if(await page.locator('#btnShortcuts').isVisible()){
        await page.locator('#btnShortcuts').focus();
        await key('Enter');
      }else await key('?');
      await page.click(custom);
      await page.click(record);
    };
    await edit();
    await key('Control+b');
    await page.locator('[data-sc-conflicts]').waitFor();
    a.equal(await current(),'Ctrl+K');
    await page.click(record);
    await key('Escape');
    a.equal(await page.locator('.sc-modal').count(),1);
    await page.click(record);
    await Promise.all([saved(),key('Control+Shift+k')]);
    a.equal(await current(),'Ctrl+Shift+K');
    a.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await page.reload();
    await page.waitForFunction(()=>booted);
    a.equal(await current(),'Ctrl+Shift+K');
    a.match(await page.getAttribute('.snav-search-btn','title'),/Ctrl\+Shift\+K/);
    await key('Control+k');
    a.equal(await page.locator('#cmdkIn').count(),0);
    await page.evaluate(()=>{
      const original=openCommandPalette;
      window.openCount=0;
      openCommandPalette=(...args)=>{window.openCount++;return original(...args)};
    });
    await key('Control+Shift+k');
    await page.locator('#cmdkIn').waitFor();
    a.equal(await page.evaluate(()=>window.openCount),1);
    await key('ArrowDown');await key('Escape');
    await page.locator('#cmdkIn').waitFor({state:'detached'});
    await edit();
    await Promise.all([saved(),key('Backspace')]);
    a.equal(await current(),'');
    await page.reload();await page.waitForFunction(()=>booted);
    a.equal(await current(),'');
    await key('Control+Shift+k');await key('Control+k');
    a.equal(await page.locator('#cmdkIn').count(),0);
    await edit();
    await key('Escape');
    await Promise.all([saved(),page.click('[data-sc-reset-all]')]);
    await key('Tab');await key('Escape');
    a.equal(await current(),'Ctrl+K');
    await key('Control+k');
    await page.locator('#cmdkIn').waitFor();
    await key('Escape');
    console.log('PASS shortcut warning, cancel, rebind, reload, dispatch once, reset',w);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
