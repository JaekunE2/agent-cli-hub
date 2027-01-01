'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const fixture = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const [width,style] of [[1280,'default'],[1280,'sakuga'],[390,'default'],[390,'sakuga']]) {
    const page = await browser.newPage({ serviceWorkers:'block',viewport: { width, height: 800 },reducedMotion:'no-preference' });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(fixture.url + '/#home');
    await page.waitForFunction(() => typeof booted !== 'undefined' && booted);
    page.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
    await page.evaluate(style => {
      applyStyle(style);
      hubMotion.setMotion('standard');
      hubVfx.setLevel('vivid');
    },style);
    if(style==='sakuga') await page.waitForFunction(()=>window.hubSakuga?.enabled());
    await page.evaluate(() => {
      window.selectionStrokes=0;
      if(window.SakugaFX) SakugaFX.slash=()=>window.selectionStrokes++;
      const host = document.createElement('div'); host.id = 'selection-fixture';
      host.style.cssText = 'position:fixed;left:5vw;top:100px;width:min(400px,90vw);z-index:200;background:white;padding:20px';
      host.innerHTML = '<div class="selection-row"><div class="msg-bubble">First message for selecting stable text</div></div>'
        + '<p id="selection-outside">Outside the message bubble</p>';
      document.body.append(host);
      messageQuote.bind(host, '.selection-row', (_row, text) => { window.selectedQuote = text; }, () => {});
    });
    const bubble = page.locator('#selection-fixture .msg-bubble');
    const box = await bubble.boundingBox();
    await page.mouse.move(box.x + 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 140, box.y + box.height / 2, { steps: 8 });
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#selection-fixture .chat-selection-actions').count(), 0);
    await page.mouse.up();
    const actions = page.locator('#selection-fixture .chat-selection-actions');
    await actions.waitFor();
    const height = await page.locator('#selection-fixture').evaluate(el => el.clientHeight);
    await page.mouse.move(box.x + 2, box.y + box.height / 2); await page.mouse.down();
    const outside = await page.locator('#selection-outside').boundingBox();
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(outside.x + 100, outside.y + 8, { steps: 3 });
      await page.mouse.move(box.x + 140, box.y + box.height / 2, { steps: 3 });
      assert.equal(await actions.count(), 1);
      assert.equal(await page.locator('#selection-fixture').evaluate(el => el.clientHeight), height);
    }
    await page.mouse.up();
    assert.equal(await page.evaluate(()=>window.selectionStrokes),0);
    await actions.getByRole('button').first().click();
    assert.ok(await page.evaluate(() => selectedQuote.length > 0));
    assert.equal(await actions.count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS',width,style,'quiet selection and reply after release');
    }
  } finally { await browser.close(); await fixture.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
