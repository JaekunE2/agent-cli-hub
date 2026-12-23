'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const { createWorkspacePrefs } = require('../routes-workspace-prefs');

(async () => {
  const prefs = createWorkspacePrefs({});
  const fixture = await require('./browser-fixture')({list: () => [], hidden: () => new Set()},
    async (url, req, res) => {
      if (url.pathname !== '/api/ui-prefs') return;
      const read = async () => {
        let data = '';
        for await (const chunk of req) data += chunk;
        return JSON.parse(data);
      };
      return prefs.handle(url.pathname, url, req, res, read, (_, code, json) => {
        res.writeHead(code, {'Content-Type': 'application/json'});
        res.end(JSON.stringify(json));
      });
    });
  const browser = await chromium.launch({args: ['--disable-gpu']});
  try {
    for (const width of [320, 1200]) {
      const page = await browser.newPage({viewport: {width, height: 800}});
      page.setDefaultTimeout(6000);
      await page.goto(fixture.url + '/?open=appearance');
      await page.selectOption('#hubStyle', width === 320 ? 'sakuga' : 'default');
      await page.selectOption('#motionMode', 'standard');
      await page.selectOption('#hubVfx', 'vivid');
      const comic = page.getByRole('switch', { name: '만화적 표현' });
      const move = page.getByRole('switch', { name: '화면 이동' });
      for (const [mode,control] of [['ink',move], ['plain',comic], ['ink',comic], ['full',move]]) {
        const saved = page.waitForResponse(r => r.url().endsWith('/api/ui-prefs') &&
          r.request().method() === 'POST' && r.request().postDataJSON().navEffect === mode);
        await control.press(mode === 'plain' ? 'Space' : 'Enter');
        assert.equal((await (await saved).json()).prefs.navEffect, mode);
        assert.equal(prefs.saveUiPrefs({navEffect: 'invalid'}).navEffect, mode);
        await page.reload();
        assert.equal(await comic.getAttribute('aria-checked'), String(mode !== 'plain'));
        assert.equal(await move.getAttribute('aria-checked'), String(mode === 'full'));
        assert.equal(await move.isDisabled(), mode === 'plain');
        const wave = await page.evaluate(() => {
          const input = document.createElement('textarea');
          document.body.append(input);
          input.value = '전송 확인';
          ChatFeed.clearSent(input);
          const result = [input.value, input.classList.contains('chat-waving')];
          input.remove();
          return result;
        });
        assert.deepEqual(wave, ['', mode !== 'plain']);
        const result = await page.evaluate(() => {
          const shaped = selector => getComputedStyle(document.querySelector(selector), '::after')
            .clipPath.startsWith('polygon(');
          const style = [shaped('#side .snav-item.sel'), shaped('.tablist .on')];
          select({kind: 'home'});
          const moved = document.getAnimations().some(a => a.id === 'hub-view-enter');
          select({kind: 'appearance'});
          return [...style, moved];
        });
        assert.deepEqual(result, [mode !== 'plain', mode !== 'plain', mode === 'full']);
      }
    }
    console.log('PASS navigation preferences, reload, validation and motion');
  } finally {
    await browser.close();
    await fixture.close();
  }
})();
