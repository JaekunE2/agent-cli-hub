'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-selection-'));
  const store = require('../projects')(path.join(dir, 'projects.json'));
  const fixture = await require('./browser-fixture')(store);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(fixture.url + '/#home');
    await page.waitForFunction(() => typeof booted !== 'undefined' && booted);
    await page.evaluate(() => {
      const host = document.createElement('div'); host.id = 'selection-fixture';
      host.style.cssText = 'position:fixed;left:360px;top:100px;width:400px;z-index:200;background:white;padding:20px';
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
    await actions.getByRole('button').first().click();
    assert.ok(await page.evaluate(() => selectedQuote.length > 0));
    assert.equal(await actions.count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS selection actions stay stable during cross-bubble dragging and reply after release');
  } finally { await browser.close(); await fixture.close(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
