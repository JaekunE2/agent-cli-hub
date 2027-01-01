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
      await p.goto(fixture.url + '/?open=appearance');
      await p.waitForSelector('.settings-index button');
      for (const style of ['default', 'sakuga']) {
        const result = await p.evaluate(async style => {
          applyStyle(style);
          hubMotion.setMotion('standard');
          const settings = document.querySelector('.settings-index button');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'primary';
          btn.style.position = 'fixed';
          btn.textContent = 'Test action';
          document.body.append(btn);
          const sample = async (mode, level, el = btn) => {
            applyNavEffect(mode);
            hubVfx.setLevel(level);
            el.click();
            el.click();
            await new Promise(requestAnimationFrame);
            const hits = el.getAnimations().filter(a => a.id === 'hub-button-wobble');
            const frames = hits[0]?.effect.getKeyframes();
            hits.forEach(a => a.cancel());
            return [hits.length, Math.abs(parseFloat(frames?.[1].translate || 0))];
          };
          const normal = await sample('full','vivid');
          const light = await sample('full','subtle');
          const ink = await sample('ink','vivid');
          const plain = await sample('plain','vivid');
          const off = await sample('full','off');
          hubMotion.setMotion('soft');
          const reduced = await sample('full','vivid');
          hubMotion.setMotion('standard');
          const composer = document.createElement('div');
          composer.className = 'chat-reply-in';
          composer.innerHTML = '<button type="button">Test</button>';
          document.body.append(composer);
          const chat = await sample('full','vivid',composer.firstChild);
          const quiet = await sample('full','vivid',settings);
          composer.remove();
          btn.remove();
          return [normal,light,ink,plain,off,reduced,chat,quiet];
        }, style);
        assert.deepEqual(result, [[1,1],[1,.55],[0,0],[0,0],[0,0],[0,0],[0,0],[0,0]]);
      }
      assert.deepEqual(errors, []);
    }
    console.log('PASS button wobble, repeat click, reduced motion and composer');
  } finally {
    await browser.close();
    await fixture.close();
  }
})();
