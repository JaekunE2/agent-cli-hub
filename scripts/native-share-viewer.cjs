'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('../hub/node_modules/playwright');

module.exports = async function testViewer({ url, origin, checkSuggestion, text }) {
  assert.equal(new URL(url).origin, origin);
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu'] });
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 840 } });
      const errors = [];
      let submits = 0;
      page.on('request', r => { if (r.url().endsWith('/suggest')) submits++; });
      page.setDefaultTimeout(6000);
      page.on('pageerror', () => errors.push('pageerror'));
      page.on('console', m => {
        if (m.type() === 'error') errors.push(m.text().includes('frame-ancestors') ? 'frame-ancestors' : 'console');
      });
      await page.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
      const response = await page.goto(url.split('#')[0] + '?no-key');
      assert.equal(response.headers()['content-security-policy'],
        "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' wss: ws:; base-uri 'none'; frame-ancestors 'none'");
      assert.equal(await page.locator('meta[http-equiv="Content-Security-Policy"]').count(), 0);
      assert.equal(await page.locator('#status').textContent(), '키 없음');
      assert.ok(await page.locator('#suggestBox').isHidden());
      await page.goto(url);
      await page.locator('#suggestBox').waitFor();
      const messages = await page.locator('#msgs').textContent();
      assert.ok(messages.includes('배포 점검 요청') && messages.includes('[REDACTED_GH_TOKEN]'));
      await page.locator('#suggestBox summary').press('Enter');
      await page.locator('#sugAuthor').fill('리뷰어');
      await page.locator('#sugText').fill(text);
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('Tab');
      await page.locator('#sugSend:focus-visible').waitFor();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('#sugStatus').textContent &&
        !document.querySelector('#sugSend').disabled);
      const status = await page.locator('#sugStatus').textContent();
      assert.ok(status.includes('제안을 보냈습니다'));
      assert.equal(submits, 1);
      assert.equal(await page.locator('#sugText').inputValue(), '');
      await checkSuggestion();
      await page.keyboard.press('Escape');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      console.log('PASS share viewer', width, 'Rust → browser → Rust, keyboard, overflow, console/page errors 0');
      await page.close();
    }
  } finally {
    await browser.close();
  }
};
