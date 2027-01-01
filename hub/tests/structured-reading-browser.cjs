'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

async function check(browser, width, agent) {
  const chat = { agent, id:'chat-' + require('node:crypto').randomUUID(), cwd:'D:\\demo',
    status:'done', revision:1, partial:'', account:'model', messages:
      Array.from({length:240}, (_, i) => ({role:i % 2 ? 'assistant' : 'user', text:'메시지 ' + i})) };
  const app = await fixture({list:()=>[], hidden:()=>new Set()}, async (url, req, res) => {
    if (url.pathname !== '/api/structured-chat') return false;
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(chat));
    return true;
  });
  const page = await browser.newPage({viewport:{width,height:720}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const refresh = async () => {
    const res = page.waitForResponse('**/api/structured-chat?*');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await res;
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  try {
    await page.goto(app.url);
    await page.evaluate(c => {
      state.sel = {kind:'structured', id:c.id};
      mountStructuredChat(document.querySelector('#view'), viewGen, c);
    }, chat);
    const rows = page.locator('[data-structured-row]');
    assert.equal(await rows.count(), 120);
    const row = page.locator('[data-structured-row="120"]');
    await row.evaluate(el => { window.original = el; el.closest('.chat-scroll').scrollTop = 0; });
    const top = await row.evaluate(el => el.getBoundingClientRect().top);
    await page.locator('[data-api-older]').click();
    assert.equal(await rows.count(), 240);
    assert.ok(Math.abs(await row.evaluate(el => el.getBoundingClientRect().top) - top) <= 1);
    if (agent === 'local') {
      await row.locator('[data-msg-action="edit"]').click();
      const editor = row.locator('textarea');
      await editor.fill('수정 초안');
      chat.messages[238].text = '후반 수정';
      chat.revision++;
      await refresh();
      assert.equal(await editor.inputValue(), '수정 초안');
      await editor.press('Escape');
      await page.getByText('후반 수정', {exact:true}).waitFor();
    }
    const scroll = page.locator('.chat-scroll');
    const read = await scroll.evaluate(el => el.scrollTop);
    chat.messages.push({role:'assistant',text:'추가 응답'});
    chat.revision++;
    await refresh();
    await page.getByText('추가 응답', {exact:true}).waitFor();
    assert.ok(await row.evaluate(el => el === window.original));
    assert.equal(await scroll.evaluate(el => el.scrollTop), read);
    await page.locator('.chat-conn-bar').getByText(/새 응답 1/).click();
    assert.ok(await scroll.evaluate(el => ChatFeed.atEnd(el)));
    await page.locator('[data-structured-row="240"]:focus').getByText('추가 응답',{exact:true}).click();
    await scroll.evaluate(el => { el.scrollTop -= 112; });
    assert.ok(await scroll.evaluate(e => Math.abs(e.scrollHeight-e.clientHeight-e.scrollTop-112)<2));
    if (width <= 760) {
      // Tap while the mobile entrance transform still offsets the first unread reply.
      await page.addStyleTag({ content: '[data-structured-row="241"] { animation-play-state: paused !important; }' });
    }
    chat.messages.push({role:'assistant',text:'묶음 첫 답변'},
      {role:'assistant',text:'긴 답변\n'.repeat(80)}, {role:'assistant',text:'묶음 끝 답변'});
    chat.revision++;
    await refresh();
    await page.locator('.chat-conn-bar').getByText(/새 응답 3/).click();
    const first = page.locator('[data-structured-row="241"]');
    assert.equal(await first.evaluate(el => el === document.activeElement), true);
    await first.evaluate(el => el.getAnimations().filter(a => a.animationName === 'hub-msg-mobile-in').forEach(a => a.finish()));
    assert.ok(await first.evaluate(el => Math.abs(el.getBoundingClientRect().top -
      el.closest('.chat-scroll').getBoundingClientRect().top - 12) < 2));
    await page.locator('.chat-shell .chat-conn-bar .scroll-bottom-btn').click();
    assert.ok(await scroll.evaluate(el => ChatFeed.atEnd(el)));
    assert.deepEqual(errors, []);
    console.log('PASS paged history, reader position, incremental updates', agent, width);
  } finally { await page.close(); await app.close(); }
}
(async () => {
  const browser = await chromium.launch({args:['--disable-gpu']});
  try { await check(browser, 1200, 'local'); await check(browser, 390, 'codex'); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
