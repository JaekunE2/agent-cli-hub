'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const app = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() });
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  try {
    for (const width of [390, 1200]) {
      const p = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: true });
      const errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(app.url);
      await p.waitForFunction(() => booted && state.terms.length);
      for (const style of ['default', 'sakuga']) {
        await p.evaluate(style => {
          applyStyle(style);
          applyTheme(innerWidth < 500 ? 'light' : 'dark');
          hubMotion.setMotion('standard');
          applyNavEffect('full');
          hubVfx.setLevel('vivid');
          return select({ kind: 'gpu' });
        }, style);
        const switchTo = (key, mode, level) => p.evaluate(async ([key, mode, level]) => {
          applyNavEffect(mode);
          hubVfx.setLevel(level);
          const find = () => document.querySelector('[role=tab][data-gtab=' + key + ']');
          find().click();
          await new Promise(requestAnimationFrame);
          const el = find();
          const a = el.getAnimations({ subtree: true }).find(a => a.animationName === 'hub-tab-glide');
          return [
            Math.sign(parseFloat(el.style.getPropertyValue('--tab-x')) || 0),
            a?.effect.getTiming().duration || 0,
            el.getAnimations().some(a => a.id === 'hub-button-wobble')
          ];
        }, [key, mode, level]);
        assert.deepEqual(await switchTo('devices', 'full', 'vivid'), [-1, 235, false]);
        await p.waitForSelector('.tab-travel', { state: 'detached' });
        assert.deepEqual(await switchTo('queue', 'full', 'subtle'), [1, 170, false]);
        assert.deepEqual(await switchTo('devices', 'ink', 'vivid'), [0, 0, false]);
        assert.deepEqual(await switchTo('queue', 'full', 'off'), [0, 0, false]);
        await p.evaluate(() => hubMotion.setMotion('soft'));
        assert.deepEqual(await switchTo('devices', 'full', 'vivid'), [0, 0, false]);
        await switchTo('queue', 'plain', 'vivid');
      }
      assert.deepEqual(errors, []);
      console.log('PASS tab movement, direction and preferences', width);
    }
  } finally {
    await browser.close();
    await app.close();
  }
})();
