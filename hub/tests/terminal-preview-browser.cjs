'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const app = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() }, (u, req, res) => {
    if (u.pathname !== '/api/overview') return false;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ consoles: [], live: [], terms: [
      { id: '7', agent: 'codex', status: 'busy', title: 'Demo', cwd: 'D:/demo', exited: null },
    ] }));
    return true;
  });
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  try {
    for (const width of [320, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      page.setDefaultTimeout(4500);
      await page.goto(app.url);
      await page.evaluate(() => select({ kind: 'terms' }));
      await page.locator('[data-tview-mode=cards]').click();
      const card = page.locator('[data-term="7"] .mini-output');
      await card.filter({ hasText: 'test terminal' }).waitFor();
      const output = data => page.evaluate(data => {
        const { ws } = minis.find(m => m.id === '7');
        ws.onmessage({ data: JSON.stringify({ type: 'data', data: '\x1b[2J\x1b[H' + data }) });
      }, data);
      await output('A\r\nB\r\nC\r\nD');
      const text = card.locator('span').last();
      await text.filter({ hasText: 'B' }).waitFor();
      assert.equal(await text.innerText(), 'B\nC\nD');
      await card.click();
      const snapshot = page.locator('.mini-snapshot');
      assert.equal(await snapshot.innerText(), 'A\nB\nC\nD');
      await output('');
      await text.filter({ hasText: '출력 대기 중' }).waitFor({ state: 'attached' });
      assert.equal(await snapshot.innerText(), 'A\nB\nC\nD');
      await page.keyboard.press('Escape');
      await card.click();
      assert.equal(await snapshot.innerText(), '아직 출력이 없습니다.');
      assert.ok(await page.locator('[data-mini-copy]').isDisabled());
      await page.keyboard.press('Escape');
      const marker = '[[HUB_PROGRESS|'+'a'.repeat(24)+'|34|[Build] 미리보기 확인]]';
      await output('before\r\n• '+marker.slice(0,23)+'\r\n  '+marker.slice(23)+'\r\nafter');
      await text.filter({ hasText: 'after' }).waitFor();
      assert.equal(await text.innerText(), 'before\nafter');
      await card.click();
      assert.equal(await snapshot.innerText(), 'before\nafter');
      await page.keyboard.press('Escape');
      await output('restored');
      await text.filter({ hasText: 'restored' }).waitFor();
      await page.close();
      console.log('PASS preview, clear, snapshot stability and repaint', width);
    }
  } finally {
    await browser.close();
    await app.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
