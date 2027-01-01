'use strict';
const assert = require('node:assert/strict');
require('./phase-fixture.cjs')(()=>{}, async ({open,post}) => {
  for (const width of [320, 1200]) {
    const page = await open(width, null, width===320);
    await page.goto(new URL('/?open=appearance',page.url()).href);
    await page.waitForFunction(()=>booted && !uiPrefsRead);
    await page.selectOption('#hubStyle', width === 320 ? 'sakuga' : 'default');
    await page.selectOption('#motionMode', 'standard');
    await page.selectOption('#hubVfx', 'vivid');
    const comic = page.getByRole('switch', { name: '만화적 표현' });
    const move = page.getByRole('switch', { name: '화면 이동' });
    for (const [mode,control] of [['ink',move], ['plain',comic], ['ink',comic], ['full',move]]) {
      const saved = page.waitForResponse(r => r.url().endsWith('/api/ui-prefs') &&
        r.request().method() === 'POST' && r.request().postDataJSON().navEffect === mode);
      await control.press(mode === 'plain' ? 'Space' : 'Enter');
      assert.equal((await (await saved).json()).prefs.navEffect, mode);
      const rejected = await post('ui-prefs',{navEffect:'invalid'});
      assert.equal(rejected.status,200);
      assert.equal((await rejected.json()).prefs.navEffect, mode);
      await page.reload();
      await page.waitForFunction(()=>booted && !uiPrefsRead);
      assert.equal(await comic.getAttribute('aria-checked'), String(mode !== 'plain'));
      assert.equal(await move.getAttribute('aria-checked'), String(mode === 'full'));
      assert.equal(await move.isDisabled(), mode === 'plain');
      const wave = await page.evaluate(() => {
        const input = document.createElement('textarea');
        document.body.append(input);
        input.value = '전송 확인';
        ChatFeed.clearSent(input);
        const result = [input.value, input.classList.contains('chat-waving')];
        input.remove();
        return result;
      });
      assert.deepEqual(wave, ['', mode !== 'plain']);
      const result = await page.evaluate(() => {
        const shaped = selector => getComputedStyle(document.querySelector(selector), '::after')
          .clipPath.startsWith('polygon(');
        const style = [shaped('#side .snav-item.sel'), shaped('.tablist .on')];
        select({kind: 'home'});
        const moved = document.getAnimations().some(a => a.id === 'hub-view-enter');
        select({kind: 'appearance'});
        return [...style, moved];
      });
      assert.deepEqual(result, [mode !== 'plain', mode !== 'plain', mode === 'full']);
    }
    console.log('PASS keyboard, saved preferences, navigation motion',width);
    await page.close();
  }
}).catch(e=>{console.error(e);process.exitCode=1;});
