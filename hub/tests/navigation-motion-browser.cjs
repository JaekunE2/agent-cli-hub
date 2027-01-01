'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const fixture = await require('./browser-fixture')({list: () => [], hidden: () => new Set()});
  const browser = await chromium.launch({args: ['--disable-gpu']});
  try {
    for (const width of [320, 1200]) {
      const p = await browser.newPage({viewport: {width, height: 800}});
      const errors = [];
      p.on('pageerror', e => errors.push(e.message));
      p.setDefaultTimeout(5000);
      await p.route('**/api/apps-store', r => r.fulfill({json: {entries: [], sources: []}}));
      await p.goto(fixture.url);
      await p.waitForFunction(() => booted && state.terms.length);
      const shape = async selector => {
        const angled = await p.locator(selector).first().evaluate(el => {
          const face = getComputedStyle(el, '::after');
          return face.display !== 'none' && face.clipPath.startsWith('polygon(');
        });
        assert.ok(angled, selector);
      };
      for (const style of ['default', 'sakuga']) {
        await p.evaluate(style => {
          applyTheme(innerWidth < 500 ? 'light' : 'dark');
          applyStyle(style);
          hubMotion.setMotion('standard');
          hubVfx.setLevel('vivid');
        }, style);
        for (const kind of ['appearance','gpu','calendar','schedules','apps','home']) {
          const entry = await p.evaluate(async kind => {
            await select({kind});
            return document.getAnimations().filter(a => a.id === 'hub-view-enter')
              .map(a => parseFloat(a.effect.getKeyframes()[0].translate));
          }, kind);
          const settings = kind === 'appearance' || kind === 'gpu';
          assert.equal(await p.locator('#view .hub-system-top').isVisible(), settings, kind);
          assert.deepEqual(entry, settings ? [] : [kind === 'home' ? -16 : 16], kind);
          await shape('#side .snav-item.sel');
          if (kind === 'appearance') {
            await p.click('.settings-index button:nth-child(2)');
            await shape('.settings-index button[aria-pressed=true]');
          }
          if (kind === 'gpu') await shape('.gpu-tabs button.on');
          if (kind === 'calendar') {
            await p.click('.cw-bar [data-cal=week]');
            await shape('.cw-bar [aria-pressed=true]');
          }
          if (kind === 'apps') {
            await p.click('#btnEmptyStore');
            await p.click('[data-ast-tab=mine]');
            await shape('.ast-tab[aria-current=page]');
          } else if (kind !== 'home') await shape('.tablist button.on');
        }
        const timing = await p.evaluate(() => {
          const entry = () => document.getAnimations().find(a => a.id === 'hub-view-enter');
          select({kind:'term', id:'2'}, 'chat');
          const first = entry();
          select({kind:'term', id:'1'}, 'chat');
          const next = entry();
          select({kind:'term', id:'2'}, 'chat');
          return [first.effect.getTiming().duration, next.effect.getTiming().duration,
            next.playState, entry().effect.getTiming().duration];
        });
        assert.deepEqual(timing, [325, 120, 'idle', 120]);
      }
      assert.deepEqual(errors,[]);
    }
    console.log('PASS Hub navigation motion and selected controls');
  } finally {
    await browser.close();
    await fixture.close();
  }
})();
