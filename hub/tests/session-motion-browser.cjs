'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const fixture = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() });
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  try {
    for (const width of [390, 1200]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(fixture.url);
      await page.waitForFunction(() => state.terms.length);
      await page.evaluate(() => {
        hubMotion.setMotion('standard');
        select({ kind: 'term', id: '2' }, 'chat', true);
      });
      for (const style of ['default', 'sakuga']) {
        for (const theme of ['system', 'light', 'dark', 'black']) {
          const result = await page.evaluate(([s, t]) => {
            applyStyle(s);
            applyTheme(t);
            const toggle = name => document.querySelector('[data-dock-toggle="' + name + '"]').click();
            const motion = () => document.getAnimations().find(a => a.id === 'hub-view-enter');
            const amount = () => Math.abs(parseFloat(motion()?.effect.getKeyframes()[0].translate || 0));
            hubVfx.setLevel('vivid');
            toggle('term');
            const term = amount();
            hubVfx.setLevel('subtle');
            if (innerWidth > 760) toggle('chat');
            toggle('chat');
            const chat = amount();
            const input = document.querySelector('[data-chat-prompt]');
            const fixed = !motion()?.effect.target.contains(input);
            input.dispatchEvent(new Event('beforeinput', { bubbles: true }));
            const stopped = !motion();
            hubVfx.setLevel('off');
            select({kind:'term',id:'2'}, 'screen', true);
            const off = !motion();
            select({kind:'term',id:'2'}, 'chat', true);
            const angled = selector => {
              const el = document.querySelector(selector);
              const face = getComputedStyle(el, '::after');
              return getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' &&
                face.display !== 'none' && face.clipPath.startsWith('polygon(');
            };
            if (innerWidth < 761) setSidebarOpen(true);
            const shapes = angled('#bar .session-views .seg button.on') && angled('.srow.sel');
            return {term,chat,fixed,stopped,off,shapes};
          }, [style, theme]);
          assert.deepEqual(result, {term:16,chat:10,fixed:true,stopped:true,off:true,shapes:true}, [width, style, theme].join(' '));
        }
      }
      assert.deepEqual(errors, []);
    }
    console.log('PASS session motion across themes, styles, composer and dock');
  } finally {
    await browser.close();
    await fixture.close();
  }
})();
