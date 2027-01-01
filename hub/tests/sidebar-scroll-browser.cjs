'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const fixture = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() });
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(fixture.url + '/#home');
    await page.waitForFunction(() => typeof booted !== 'undefined' && booted);
    await page.evaluate(() => {
      HubPlugins.register({ id: 'scroll-fixture', nav: Array.from({ length: 12 }, (_, i) => ({
        key: 'fixture-nav-' + i, label: 'Fixture menu ' + i, icon: ICO.grid,
      })) });
      state.recent = Array.from({ length: 35 }, (_, i) => ({ sessionId: 'fixture-' + i,
        agent: 'codex', title: 'Session ' + i, cwd: 'D:/demo', mtime: Date.now() - i * 1000 }));
      state.recentByAgent = {};
      renderSide();
    });
    const more = page.locator('#side [data-more-history]');
    assert.equal(await page.locator('#side [data-key^="recent:fixture-"]').count(),12);
    await more.press('Enter');
    assert.equal(await page.locator('#side [data-key^="recent:fixture-"]').count(),35);
    const row = page.locator('#side [data-key="recent:fixture-34"] .srow-open');
    await row.scrollIntoViewIfNeeded();
    const before = await page.locator('#side').evaluate(el => el.scrollTop);
    assert.ok(before > 300);
    // A timing badge must fit the existing header while a user selects a row.
    await page.evaluate(()=>{state.sidePerf={apiMs:831,recMs:831,recTiming:{slowReason:'디스크 스캔',discoverMs:810,previewMs:5}}});
    await row.click();
    await page.waitForTimeout(500);
    const after = await page.locator('#side').evaluate(el => el.scrollTop);
    assert.ok(Math.abs(after - before) < 3, `selection moved sidebar from ${before} to ${after}`);
    await page.evaluate(() => { state.terms[0].title += ' updated'; renderSide(); });
    await page.waitForTimeout(100);
    const refreshed = await page.locator('#side').evaluate(el => el.scrollTop);
    assert.ok(Math.abs(refreshed - before) < 3, `refresh moved sidebar from ${before} to ${refreshed}`);
    const activity = await page.evaluate(() => {
      const now = Date.now();
      const term = { agent: 'codex', exited: null, status: 'idle', lastInputAt: now - 16000000 };
      state.terms = [
        { ...term, id: '61', title: 'Older idle', lastActivityAt: now - 14000000 },
        { ...term, id: '62', title: 'Newer idle after restore', lastActivityAt: now - 7000000, lastOutputAt: now, startedAt: now },
        { ...term, id: '63', title: 'Recent meaningful output', lastOutputAt: now - 5000 },
      ];
      const rows = () => Array.from(document.querySelectorAll('.side-history .srow[data-key^="term:"]'), el => el.dataset.key);
      state.recentFilter = '';
      renderSide();
      const all = rows();
      const recovered = document.querySelector('.side-history .srow[data-key="term:62"]');
      state.recentFilter = 'live';
      renderSide();
      return { all, active: rows(), dormant: recovered?.textContent.includes('유휴'), tooltip: recovered?.title };
    });
    assert.deepEqual(activity.all, ['term:63', 'term:62', 'term:61']);
    assert.deepEqual(activity.active, ['term:63']);
    assert.equal(activity.dormant, true);
    assert.match(activity.tooltip, /마지막 활동/);
    assert.deepEqual(errors, []);
    console.log('Sidebar selection and refresh preserve scroll; pageerror: 0');
  } finally { await browser.close(); await fixture.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
