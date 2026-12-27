'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const app = await require('./chat-progress-fixture.cjs')('ko');
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  try {
    for (const width of [320, 390]) {
      const p = await browser.newPage({ viewport: { width, height: 760 }, hasTouch: true, isMobile: true });
      p.setDefaultTimeout(6500);
      const item = { path: 'D:\\demo\\final & report.txt', name: 'final & report.txt', kind: 'text', ext: 'txt', size: 12 };
      await p.route(/\/api\/artifacts\?/, r => r.fulfill({ json: { items: [item] } }));
      await p.route(/\/api\/artifact-file\?/, r => r.fulfill({ contentType: 'text/plain', body: 'sample reply' }));
      await p.route(/\/api\/transcript\?/, r => r.fulfill({ json: {
        messages: [{ role: 'user', text: '"' + item.path + '"' }], size: 1, total: 1
      } }));
      await p.route('**/api/overview*', async route => {
        const response = await route.fetch();
        const json = await response.json();
        json.terms.find(t => t.id === '2').sessionId = 'codex-test';
        await route.fulfill({ response, json });
      });
      await p.goto(app.url);
      await p.waitForFunction(() => state.terms.length);
      await p.evaluate(() => {
        applyStyle('sakuga');
        select({ kind: 'term', id: '2' }, 'chat', true);
      });
      const positions = async () => {
        await p.waitForSelector('.smart-switch:enabled');
        return p.locator('.session-views button:visible').evaluateAll(buttons =>
          buttons.map(b => [b.offsetLeft, b.offsetWidth]));
      };
      const chat = await positions();
      await p.tap('[data-tab=files]');
      assert.deepEqual(await positions(), chat);
      const next = (await p.getAttribute('.smart-switch', 'aria-checked')) !== 'true';
      await p.tap('.smart-switch');
      await p.waitForSelector(`.smart-switch[aria-checked=${next}]:enabled`);
      assert.ok(await p.evaluate(file => askArtifactQuestion([file]), item));
      await p.waitForSelector(`.smart-switch[aria-checked=${next}]:enabled`);
      for (const selector of ['.msg.user .msg-bubble', '.chat-reply-in', '[data-chat-prompt]']) {
        assert.equal(await p.locator(selector).first().evaluate(el => getComputedStyle(el).backgroundImage), 'none');
      }
      for (const selector of ['.att-preview .att-chip-name', '.msg.user .art-chip']) {
        await p.tap(selector);
        await p.locator('#avBody').getByText('sample reply').waitFor();
        await p.tap('#avClose');
      }
      await p.tap('.att-chip-rm');
      assert.equal(await p.locator('.att-preview').count(), 0);
      await p.route(/\/api\/upload\?/, r => r.fulfill({ json: { path: 'D:\\uploads\\image.png' } }));
      const buffer = await p.screenshot({ clip: { x: 0, y: 0, width: 4, height: 4 } });
      await p.locator('.chat-comp-host .fpick').first().setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer });
      await p.tap('.att-preview .att-thumb');
      await p.waitForFunction(() => document.querySelector('[data-chat-preview]')?.naturalWidth === 4);
      console.log('PASS mobile SMART and attachment preview', width);
    }
    const relay = await browser.newPage({ isMobile: true, hasTouch: true, acceptDownloads: true });
    relay.setDefaultTimeout(6000);
    await relay.addInitScript(() => { window.HUB_RELAY_BASE = '/h/mock'; window.HUB_RELAY = true; });
    const data = Buffer.alloc(524291, 7);
    data.write('end', 524288);
    let changed = true, retry = true, downloads = 0;
    relay.on('download', () => downloads++);
    await relay.route('**/api/artifact-file?*', r => {
      const range = r.request().headers().range;
      if (range === 'bytes=524288-1048575' && retry) {
        retry = false;
        return r.fulfill({status:502});
      }
      const start = range === 'bytes=0-524287' ? 0 : 524288;
      assert.equal(range, 'bytes='+start+'-'+(start+524287));
      const end = Math.min(start+524287, data.length-1);
      return r.fulfill({ status:206, body:data.subarray(start,end+1), headers:{
        'content-range':'bytes '+start+'-'+end+'/'+data.length, etag:changed && start ? '"v2"' : '"v1"'
      }});
    });
    await relay.goto(app.url);
    await relay.evaluate(size => {
      const item = {path:'sample.zip', name:'sample.zip', kind:'file', ext:'zip', size};
      const card = createChatArtifactCard('test', item, artUrl('test',item.path));
      card.id = 'relay-check';
      card.style.cssText = 'position:fixed;inset:0;z-index:2147483600';
      document.body.append(card);
    }, data.length);
    const button = relay.locator('#relay-check .chat-result-download');
    await button.tap();
    await relay.waitForFunction(() => document.querySelector('#relay-check a').textContent === '다시 시도');
    assert.equal(downloads, 0);
    changed = false;
    retry = true;
    const [saved] = await Promise.all([relay.waitForEvent('download'), button.tap()]);
    assert.equal(saved.suggestedFilename(), 'sample.zip');
    assert.deepEqual(require('node:fs').readFileSync(await saved.path()), data);
    assert.equal(downloads, 1);
    console.log('PASS relay download rejects changed files and retries transient errors');
  } finally {
    await browser.close();
    await app.close();
  }
})();
