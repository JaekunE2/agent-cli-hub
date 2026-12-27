'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const app = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const p = await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true});
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on('pageerror', e=>errors.push(e.message));
    await require('./ui-catalog/mock.cjs')(p,app.url,'light');
    await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true));
    await p.locator('.session-head').waitFor();
    await p.evaluate(()=>history.replaceState(null,'',location.pathname+location.hash));
    await p.reload();
    await p.waitForFunction(()=>booted);
    await p.locator('.session-head').waitFor();
    for (const style of ['sakuga','default']) {
      for (const width of [320,360,390,430,760]) {
        await p.setViewportSize({width,height:780});
        const ok = await p.evaluate(style=>{
          applyStyle(style);
          const box = sel=>document.querySelector(sel).getBoundingClientRect();
          const menu = document.getElementById('btnMenu');
          const onMenu = ()=>{
            const r=box('#btnMenu');
            return menu.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          };
          state.hubUpdateAvailable={tag:'v1.0.9'};
          state.hubDown=true;
          paintHubStatusBanner();
          HUB_UX.syncNetStatus(true);
          const offline=box('#diskBanner').bottom <= box('#btnMenu').top && onMenu() && !box('#hubNetBar').height;
          state.hubUpdateAvailable=null;
          state.hubDown=false;
          paintHubStatusBanner();
          HUB_UX.syncNetStatus(false);
          HUB_UX.showSessionDoneBanner({termId:'7',title:'긴 작업 이름 '.repeat(10)});
          const net=box('#hubNetBar'), done=box('#hubDoneBanner');
          const fits=[net,done].every(r=>r.left>=0 && r.right<=innerWidth && r.top>=box('#bar').bottom);
          return offline && fits && onMenu() && net.bottom<=done.top && done.bottom<=box('#view').top;
        }, style);
        assert.ok(ok,style+' '+width);
      }
    }
    await p.tap('[data-done-close]');
    await p.tap('#btnMenu');
    await p.locator('body.drawer').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS reload, update, offline, reconnect, completion and menu hit targets');
  } finally { await browser.close();await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
