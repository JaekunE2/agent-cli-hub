'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const { app } = await require('./chat-session-fixture')();
  const b = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const mobile of [false, true]) {
      const p = await b.newPage({viewport:{width:mobile?390:1300,height:820},isMobile:mobile,hasTouch:mobile});
      p.setDefaultTimeout(8000);
      await p.addInitScript(() => Object.assign(localStorage, {
        'ach-style':'sakuga','ach-theme':'light','ach-nav-effect':'full',
        'ach-vfx':'vivid','ach-motion':'standard','ach-session-filter':'live'
      }));
      const terms = [1,2,3,4].map(i => ({
        id:String(i), agent:'codex', startedAt:1000, sessionId:'demo-'+i,
        exited:null, status:'busy', title:'S'+i
      }));
      await p.route('**/api/overview*', r => r.fulfill({json:{terms,consoles:[],live:[]}}));
      await p.goto(app.url+'/?open=t:1&tab=chat');
      await p.waitForFunction(() => booted);
      if (mobile) await p.evaluate(() => setSidebarOpen(true));
      const row = p.locator('#side .srow[data-key="term:2"]').first();
      const open = row.locator('.srow-open');
      if (mobile) {
        await open.tap();
        await p.waitForTimeout(350);
        await p.evaluate(() => setSidebarOpen(true));
      } else {
        await open.click();
        await p.locator('#side .srow[data-key="term:3"]').first().hover();
      }
      await p.waitForTimeout(450);
      assert.ok(await row.evaluate(el => {
        const back = getComputedStyle(el,'::before'), face = getComputedStyle(el,'::after');
        return el.matches('.sel') && back.content !== 'none' && face.content !== 'none'
          && face.boxShadow.includes(back.backgroundColor) && face.boxShadow.includes('inset')
          && back.backgroundColor !== face.backgroundColor && back.clipPath === face.clipPath
          && ![...document.querySelectorAll('#side .srow:hover:not(.sel)')]
            .some(e => getComputedStyle(e,'::before').backgroundColor === back.backgroundColor);
      }), mobile?'tap and reopen':'click then leave');

      await p.reload();
      await p.waitForFunction(() => booted && state.sel.id === '2');
      if (!mobile) assert.ok(await p.evaluate(() => {
        for (const id of ['4','2','4','1']) {
          state.sel = {kind:'term',id};
          renderSide(false);
          const el = document.querySelector('#side .srow.sel');
          const anim = el.getAnimations({subtree:true}).find(a => a.animationName === 'feedback-slide');
          if (!anim || el.dataset.key !== 'term:'+id) return false;
          anim.pause();
          for (const t of [0,24,60,90]) {
            anim.currentTime = t;
            const css = getComputedStyle(el,'::before');
            const m = new DOMMatrix(css.transform), half = parseFloat(css.height)/2;
            if (!half || Math.abs(m.f) + m.d*half > half+.1) return false;
          }
        }
        return true;
      }), 'selection overflow');
    }
    console.log('PASS session selection, touch, reload and motion');
  } finally { await b.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
