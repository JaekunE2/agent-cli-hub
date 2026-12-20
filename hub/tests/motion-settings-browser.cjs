const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  const fixture = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() });
  try {
    for (const width of [360, 1280]) {
      const page = await browser.newPage({ viewport: {width, height: 820}, colorScheme: width===360?'light':'dark' });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(4000);
      await page.goto(fixture.url + '/?open=appearance');
      const control = page.locator('#motionMode');
      await control.selectOption('off');
      await page.reload();
      await control.waitFor();
      assert.equal(await control.inputValue(), 'off');
      for (const value of ['off','soft','standard']) {
        await control.selectOption(value);
        assert.equal(await page.evaluate(() => window.hubMotion.reduced()), value !== 'standard');
        const count = await control.evaluate(el => {
          window.hubMotion.burst(el,true);
          return document.querySelectorAll('.motion-bit').length;
        });
        assert.equal(count, value === 'standard' ? 6 : 0);
        const brand = page.locator('#mBrandHome:visible,#brandHome:visible').first();
        await brand.click();
        const popup = page.locator('#srvStatusPop');
        assert.equal(await popup.evaluate(el => getComputedStyle(el).animationName),
          value === 'standard' ? 'hub-unfold' : 'none');
        // Sample one render so a service refresh cannot change the content between frames.
        const positions = await popup.evaluate(el => {
          const anim = el.getAnimations().find(a => a.animationName === 'hub-unfold');
          const button = el.querySelector('#btnPopUsage');
          return [0, .25, .5, .75, 1].map(f => {
            if (anim) anim.currentTime = f * anim.effect.getTiming().duration;
            return button.getBoundingClientRect().y;
          });
        });
        assert.equal(new Set(positions).size, 1);
        if (value === 'standard') {
          await page.emulateMedia({ reducedMotion: 'reduce' });
          assert.equal(await popup.evaluate(el => getComputedStyle(el).animationName), 'none');
        }
        await page.keyboard.press('Escape');
      }
      await page.locator('.motion-bit').first().waitFor({state:'detached'});
      if (process.env.MOTION_QA) await page.locator('[aria-labelledby=sgMotion]').screenshot({
        path:path.join(process.env.MOTION_QA,'mode'+width+'.png') });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const motion = await page.evaluate(() => {
        document.documentElement.dataset.style = 'sakuga';
        window.hubVfx.setLevel('vivid');
        const tabs = document.createElement('div');
        tabs.setAttribute('role', 'tablist');
        tabs.style.cssText = 'position:fixed;top:0;right:0';
        tabs.innerHTML = '<button role="tab">A</button><button role="tab">B</button>';
        document.body.append(tabs);
        const tab = tabs.lastChild;
        tab.click();
        const wind = document.querySelector('.sakuga-wind path');
        const gust = getComputedStyle(wind).animationName;
        const tabKana = document.querySelectorAll('.vfx-kana').length;
        const wave = [...tabs.children].map(button =>
          button.getAnimations().find(a => a.id === 'sakuga-hit')?.effect.getTiming().delay);
        const toggle = document.createElement('button');
        toggle.className = 'smart-switch';
        toggle.innerHTML = '<i></i>';
        tabs.prepend(toggle);
        toggle.setAttribute('aria-checked', 'true');
        toggle.click();
        const crest = document.querySelector('.sakuga-wave path');
        const anim = crest.getAnimations().find(a => a.effect.getKeyframes().some(frame => frame.d));
        anim.pause();
        anim.currentTime = anim.effect.getTiming().duration / 2;
        const height = crest.getBBox().height;
        toggle.setAttribute('aria-checked', 'false');
        toggle.click();
        const single = document.querySelectorAll('.sakuga-accent').length === 1
          && document.querySelectorAll('.sakuga-wave path').length === 1 && tabKana === 1 && document.querySelectorAll('.vfx-kana').length === 1
          && !document.querySelector('.sakuga-drops,.vfx-ray,.vfx-shard,.vfx-edge-pulse');
        tab.removeAttribute('role');
        tab.className = 'chat-send-btn';
        tab.click();
        const label = document.querySelector('.vfx-kana').getBoundingClientRect();
        const slash = document.querySelector('.sakuga-slash').getBoundingClientRect();
        return [wave, gust, height > 10, single, label.top > slash.bottom,
          label.left >= 0 && label.right <= innerWidth];
      });
      assert.deepEqual(motion, [[45, 0], 'sakuga-gust', true, true, true, true]);
      assert.deepEqual(errors, []);
    }
    console.log('PASS motion modes, storage, particle cleanup');
  } finally {
    await browser.close();
    await fixture.close();
  }
})().catch(error => { console.error(error); process.exitCode=1; });
