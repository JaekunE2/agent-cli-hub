'use strict';
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');

(async () => {
  const app = await require('./browser-fixture')({ list:()=>[], hidden:()=>new Set() });
  const browser = await chromium.launch({ args:['--disable-gpu'] });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const gpu = { gpus:[{index:0, util:25}], waiting:[], active:[] };
    await page.route('**/api/gpu', route => route.fulfill({json:gpu}));
    await page.goto(app.url);
    await page.evaluate(() => select({kind:'term', id:'1'},'chat'));
    const input = page.locator('[data-chat-prompt]:visible').first();
    await input.fill('첫 글자');
    const count = await input.evaluate(async el => {
      const frame = () => new Promise(requestAnimationFrame);
      await frame();
      const bar = el.closest('.chat-reply-bar');
      let mutations = 0;
      const observer = new MutationObserver(entries => { mutations += entries.length; });
      for (const node of bar.querySelectorAll('.chat-smart-bar,.slash-menu,button.ghost[hidden]')) {
        observer.observe(node,{attributes:true,attributeFilter:['hidden'],childList:true});
      }
      el.value += ' 입력';
      el.dispatchEvent(new InputEvent('input',{bubbles:true}));
      await frame();
      mutations += observer.takeRecords().length;
      observer.disconnect();
      return mutations;
    });
    assert.equal(count,0);
    await input.fill('/');
    await page.locator('.slash-menu:visible').first().waitFor();
    await input.press('Escape');
    await page.locator('.slash-menu:visible').first().waitFor({state:'hidden'});
    await page.evaluate(async () => {
      await refreshGpu();
      window.paintCalls = 0;
      const paint = queueHubPaint;
      queueHubPaint = (...args) => { window.paintCalls++; paint(...args); };
    });
    gpu.gpus[0].util = 42;
    assert.deepEqual(await page.evaluate(async () => {
      await refreshGpu();
      return [state.gpu.gpus[0].util, window.paintCalls];
    }), [42,0]);
    gpu.waiting.push({id:'wait'});
    assert.equal(await page.evaluate(async () => { await refreshGpu(); return window.paintCalls; }),1);
    console.log('PASS composer, slash menu and GPU queue repaint');
  } finally { await browser.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
