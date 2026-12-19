'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // This layout check never writes to a terminal or switches accounts.
    await page.route('**/api/**', route => route.request().method() === 'POST'
      ? route.fulfill({ status: 409, json: { ok: false, error: 'Read-only layout test' } }) : route.continue());
    await page.goto(process.env.HUB_URL || 'http://127.0.0.1:7777/');
    await page.waitForFunction(() => booted && state.terms?.length);
    await page.evaluate(() => select({ kind: 'term', id: state.terms.find(t => t.claude && t.exited === null).id }, 'chat'));
    await page.locator('.chat-reply-in textarea').waitFor();
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForFunction(() => Math.abs(document.body.getBoundingClientRect().height - visualViewport.height) < 2);
      const bounds = await page.evaluate(() => {
        const controls = [...document.querySelectorAll('.session-actions > button')].filter(e => e.getBoundingClientRect().width);
        return { overflow: document.documentElement.scrollWidth > innerWidth,
          controls: controls.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, right: r.right, y: r.y, height: r.height }; }),
          input: document.querySelector('.chat-reply-in textarea').getBoundingClientRect().width };
      });
      assert.equal(bounds.overflow, false, `page overflow at ${width}`);
      assert.ok(bounds.input > 150, `input too narrow at ${width}: ${bounds.input}`);
      for (const r of bounds.controls) { assert.ok(r.x >= 0 && r.right <= width + 1); assert.ok(r.height >= 44); }
      assert.ok(new Set(bounds.controls.map(r => Math.round(r.y))).size === 1, 'account actions wrap');
    }
    await page.setViewportSize({ width: 390, height: 420 });
    await page.locator('.chat-reply-in textarea').focus();
    await page.waitForFunction(() => document.body.getBoundingClientRect().height <= 421);
    const input = await page.locator('.chat-reply-in').boundingBox();
    assert.ok(input.y >= 0 && input.y + input.height <= 421, 'composer outside reduced viewport');
    await page.evaluate(() => setSidebarOpen(true));
    assert.ok(await page.locator('.side').isVisible());
    await page.locator('#backdrop').click({ position: { x: 380, y: 200 } });
    await page.waitForFunction(() => !document.body.classList.contains('drawer'));
    await page.setViewportSize({ width: 390, height: 844 });
    if (process.env.HUB_SCREENSHOT) await page.screenshot({ path: process.env.HUB_SCREENSHOT });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.waitForFunction(() => !document.documentElement.style.getPropertyValue('--mobile-vh'));
    assert.deepEqual(errors, []);
    console.log('PASS 320/360/390/430px layout, touch controls, reduced viewport composer, sidebar dismissal, desktop reset');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
