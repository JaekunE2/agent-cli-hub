'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const app = await require('./browser-fixture')({list:()=>[], hidden:()=>new Set()});
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const p = await browser.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(6000);
    const gpu = {key:'box:0', host:'box', name:'RTX', index:0, util:0, usedMB:190, totalMB:1000};
    const data = {gpus:[gpu], servers:[{id:'box',name:'Remote',enabled:true}], active:[],waiting:[]};
    await p.route('**/api/gpu', r => r.fulfill({json:data}));
    await p.goto(app.url);
    await p.waitForFunction(() => booted);
    await p.evaluate(async () => {
      applyTheme('light'); applyStyle('sakuga'); hubVfx.setLevel('vivid');
      await refreshGpu(); await select({kind:'gpu'});
    });
    await p.locator('[role=tab][data-gtab=devices]').click();
    const row = p.locator('[data-device-row="box:0"]');
    const drawer = p.locator('[data-gpu-device="box:0"]');
    await row.locator('sakuga-dial').waitFor();
    const check = async root => {
      const dial = root.locator('sakuga-dial');
      assert.equal(await dial.locator('.read').innerText(), '코어 '+gpu.util+'%');
      assert.equal(await dial.locator('.mem-label').innerText(), 'VRAM '+gpu.usedMB/10+'%');
      const angle = await dial.locator('.ptr').getAttribute('transform');
      assert.ok(Math.abs(Number(angle.split('rotate(')[1].slice(0,-1)) - (gpu.util*2.48-124)) < .1);
      assert.ok(await dial.locator('.mem-fill').getAttribute('d'));
    };
    await check(row);
    assert.equal(await row.locator('.ubar i').first().evaluate(el => el.style.width),'0%');
    await row.locator('[data-gdev]').click();
    await check(drawer);
    const previous = await drawer.locator('sakuga-dial').elementHandle();
    Object.assign(gpu,{util:73,usedMB:610});
    await p.evaluate(() => refreshGpu());
    assert.ok(await previous.evaluate(el => el.isConnected));
    await check(drawer);
    await check(row);
    gpu.util = null;
    await p.evaluate(() => refreshGpu());
    assert.equal(await drawer.locator('sakuga-dial').count(),0);
    assert.match(await row.innerText(),/미측정/);
    assert.deepEqual(errors,[]);
    console.log('PASS GPU core, VRAM, live detail and missing sample');
  } finally { await browser.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
