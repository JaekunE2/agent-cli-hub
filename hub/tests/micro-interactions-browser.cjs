const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  const fixture = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() });
  try {
    for (const reduce of [false, true]) {
      const page = await browser.newPage({
        reducedMotion: reduce ? 'reduce' : 'no-preference',
        viewport: { width: reduce ? 360 : 1280, height: 800 },
      });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(fixture.url + '/?open=appearance');
      await page.locator('.settings-index button').first().waitFor({ timeout: 4000 });
      const result = await page.evaluate(async () => {
        const filter = document.querySelector('#sideFilter');
        filter.value = 'test';
        filter.dispatchEvent(new Event('input'));
        filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        const residue = !!document.querySelector('.filter-residue');
        state.gpuTab = 'queue';
        state.gpu = { waiting: [{ id: 'a', status: 'waiting' }] };
        paintGpu();
        state.gpu.waiting.push({ id: 'b', status: 'waiting' });
        paintGpu();
        const badge = document.querySelector('[data-wait-count]');
        const metric = getComputedStyle(badge).animationName;
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        document.body.append(checkbox);
        checkbox.click();
        const check = checkbox.getAnimations().length > 0;
        const btn = document.createElement('button');
        btn.innerHTML = ICO.copy;
        document.body.append(btn);
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
        await copyText('sample', btn);
        const success = getComputedStyle(btn, '::before').content.includes('✓');
        return [filter.value, residue, badge.textContent, metric, check, success];
      });
      assert.deepEqual(result, ['', !reduce, '2', reduce ? 'none' : 'feedback-pop', !reduce, true]);
      assert.deepEqual(errors, []);
    }
    console.log('PASS filter, queue, checkbox, copy and reduced motion');
  } finally {
    await browser.close();
    await fixture.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
