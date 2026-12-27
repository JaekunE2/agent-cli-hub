'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const terms = Array.from({ length: 8 }, (_, i) => ({
    id: String(i + 1), agent: 'codex', sessionId: 'ref-' + i, title: '같은 제목', exited: null,
    cwd: `D:/work/client-${i}/src`, folderContext: { primaryCwd: `D:/work/client-${i}/src` },
  }));
  let launches = 0;
  const app = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() }, (u, req, res) => {
    if (u.pathname === '/api/term/new') launches++;
    if (u.pathname !== '/api/overview') return;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ terms, consoles: [], live: [] }));
    return true;
  });
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(4200);
    await p.goto(app.url + '/#home');
    await p.waitForFunction(() => booted && !!window.HubSidebarApps);
    await p.click('#mBrandHome');
    const status = p.locator('#srvStatusPop');
    for (const width of [390, 412, 320, 390]) {
      await p.setViewportSize({ width, height: 844 });
      await p.waitForFunction(() => {
        const el = document.querySelector('#srvStatusPop');
        const r = el.getBoundingClientRect();
        return r.left === 8 && innerWidth - r.right === 8 && el.scrollWidth === el.clientWidth;
      });
    }
    await p.keyboard.press('Escape');
    await status.waitFor({ state: 'detached' });
    await p.evaluate(() => {
      state.favs = new Set(state.terms.slice(0, 6).map(t => 'term:' + t.id));
      renderSide();
    });
    await p.click('#btnMenu');
    await p.waitForSelector('#side [data-see-apps]');
    const rows = n => p.locator(n).count();
    assert.equal(await rows('[data-side-favs] .srow'), 2);
    assert.equal(await rows('[data-side-app-chip]'), 2);
    const visible = await p.locator('.side-history .srow').evaluateAll(els => els.filter(el =>
      el.getBoundingClientRect().bottom <= document.querySelector('#side').getBoundingClientRect().bottom).length);
    assert.ok(visible >= 3, `visible rows ${visible}`);
    await p.click('[data-see-favs]');
    await p.click('[data-see-apps]');
    assert.equal(await rows('[data-side-favs] .srow'), 6);
    assert.ok(await rows('[data-side-app-chip]') >= 3);
    assert.equal(await rows('#homeStats [data-hnav="terms"], #homeLists :is([data-open-term],[data-open-con])'), 0);
    assert.equal(await rows('#homeLists [data-hnav="terms-recent"]'), 1);
    await p.evaluate(() => resumeRecentSession('ref-0'));
    assert.equal(await p.evaluate(() => state.sel.kind), 'term');
    assert.equal(launches, 0);
    assert.deepEqual(errors, []);
    console.log('PASS mobile navigation, home cards and linked history');
  } finally { await browser.close(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
