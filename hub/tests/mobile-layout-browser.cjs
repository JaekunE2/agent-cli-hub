'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const browser = await chromium.launch({ args:['--disable-gpu'] });
  const fixture = process.env.HUB_URL ? null : await require('./chat-session-fixture')();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [];
    if(fixture)await page.addInitScript(()=>{
      window.SpeechRecognition=class {
        start(){this.onstart()}
        stop(){this.onend()}
      };
    });
    page.on('pageerror', e => errors.push(e.message));
    // This layout check never writes to a terminal or switches accounts.
    await page.route('**/api/**', route => route.request().method() === 'POST'
      ? route.fulfill({ status: 409, json: { ok: false, error: 'Read-only layout test' } }) : route.continue());
    await page.goto(process.env.HUB_URL || fixture.app.url);
    await page.waitForFunction(() => booted && state.terms?.length);
    await page.evaluate(() => {
      const live=state.terms.filter(t=>t.exited===null);
      const target=live.find(t=>t.claude) || live.find(t=>t.sessionId);
      if(!target)throw new Error('No active chat session for layout check');
      return select({kind:'term',id:target.id},'chat');
    });
    await page.locator('.chat-reply-in textarea').waitFor();
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForFunction(() => Math.abs(document.body.getBoundingClientRect().height - visualViewport.height) < 2);
      const bounds = await page.evaluate(() => {
        const controls = [...document.querySelectorAll('.session-actions > button')].filter(e => e.getBoundingClientRect().width);
        return { overflow: document.documentElement.scrollWidth > innerWidth,
          controls: controls.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, right: r.right, y: r.y, height: r.height }; }),
          input: document.querySelector('.chat-reply-in textarea').getBoundingClientRect().width };
      });
      assert.equal(bounds.overflow, false, `page overflow at ${width}`);
      if(fixture && width===320){
        const mic=page.locator('[data-chat-mic]');
        assert.equal(await mic.isVisible(),false);
        await page.locator('[data-chat-tools]').tap();
        await page.getByRole('menuitem',{name:'더 보기',exact:true}).tap();
        await page.getByText('음성 입력 시작',{exact:true}).tap();
        await page.getByRole('button',{name:'음성 입력 중지'}).tap();
        await mic.waitFor({state:'hidden'});
      }
      if(fixture && width>=390)await page.locator('[data-chat-mic]').waitFor();
      assert.ok(bounds.input > 150, `input too narrow at ${width}: ${bounds.input}`);
      for (const r of bounds.controls) { assert.ok(r.x >= 0 && r.right <= width + 1); assert.ok(r.height >= 44); }
      assert.ok(new Set(bounds.controls.map(r => Math.round(r.y))).size === 1, 'account actions wrap');
    }
    await page.setViewportSize({ width: 390, height: 420 });
    await page.locator('.chat-reply-in textarea').focus();
    await page.waitForFunction(() => document.body.getBoundingClientRect().height <= 421);
    const input = await page.locator('.chat-reply-in').boundingBox();
    assert.ok(input.y >= 0 && input.y + input.height <= 421, 'composer outside reduced viewport');
    await page.evaluate(() => setSidebarOpen(true));
    assert.ok(await page.locator('.side').isVisible());
    await page.locator('#backdrop').click({ position: { x: 380, y: 200 } });
    await page.waitForFunction(() => !document.body.classList.contains('drawer'));
    await page.setViewportSize({ width: 390, height: 844 });
    if (process.env.HUB_SCREENSHOT) await page.screenshot({ path: process.env.HUB_SCREENSHOT });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.waitForFunction(() => !document.documentElement.style.getPropertyValue('--mobile-vh'));
    assert.deepEqual(errors, []);
    console.log('PASS 320/360/390/430px layout, touch controls, reduced viewport composer, sidebar dismissal, desktop reset');
  } finally { await browser.close(); await fixture?.app.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
