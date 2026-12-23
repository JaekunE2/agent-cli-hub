'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const terms = ['1','2','3'].map(id => ({ id, agent:'codex', title:'test '+id,
    status:'idle', exited:null, startedAt:Date.now(), responseKind:id === '2' ? 'approval' : '' }));
  const app = await require('./browser-fixture')({list:()=>[], hidden:()=>new Set()}, (url, req, res) => {
    if (url.pathname !== '/api/overview') return false;
    res.writeHead(200, {'content-type':'application/json'}).end(JSON.stringify({terms, consoles:[], live:[]}));
    return true;
  });
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  try {
    for (const width of [320, 1200]) {
      const p = await browser.newPage({ viewport: { width, height: 760 }, hasTouch: true });
      await p.goto(app.url);
      await p.waitForFunction(() => booted && state.terms.length);
      if (width === 320) await p.tap('#btnMenu');
      const done = p.locator('[data-sfilt=done]');
      const menu = p.locator('[data-session-menu]');
      const strip = p.locator('.side-status-chips');
      const motion = await p.evaluate(() => {
        applyStyle(innerWidth === 320 ? 'sakuga' : 'default');
        hubMotion.setMotion('standard');
        applyNavEffect('full');
        hubVfx.setLevel('vivid');
        state.unreadTerms = new Set(['3']);
        renderSide();
        return [...document.querySelectorAll('.status-alert')].map(b =>
          getComputedStyle(b).animationIterationCount === 'infinite' && b.parentElement.scrollWidth <= b.parentElement.clientWidth);
      });
      assert.deepEqual(motion, [true,true]);
      assert.ok((await strip.boundingBox()).height <= 36);
      assert.equal(await strip.locator('[data-sfilt]').count(), 5);
      assert.equal(await done.getAttribute('aria-label'), '완료 1건, 미확인 완료 1건');
      await p.tap('[data-sfilt=waiting]');
      assert.equal(await p.locator('.side-history .srow').first().getAttribute('data-key'),'term:1');
      await done.tap();
      const row = p.locator('.side-history .srow').first();
      assert.equal(await row.getAttribute('data-key'), 'term:3');
      assert.match(await row.innerText(), /미확인 완료/);
      await row.locator('.srow-open').tap();
      assert.equal(await p.evaluate(() => state.unreadTerms.has('3')), false);
      // The mobile drawer defers painting hidden rows until it reopens.
      if (width === 320) await p.tap('#btnMenu');
      await done.waitFor({state:'visible'});
      assert.equal(await done.locator('.status-alert').count(), 0);
      await p.evaluate(() => { state.unreadTerms.add('1'); renderSide(); });
      await menu.tap();
      await p.getByRole('menuitem', { name: /모두 읽음 처리/ }).tap();
      assert.equal(await done.locator('.status-alert').count(), 0);
      await p.tap('[data-sfilt=attention]');
      assert.equal(await row.getAttribute('data-key'), 'term:2');
      await p.tap('[data-sfilt=""]');
      assert.equal(await done.isVisible(), true);
      console.log('PASS compact session filters', width);
    }
  } finally {
    await browser.close();
    await app.close();
  }
})();
