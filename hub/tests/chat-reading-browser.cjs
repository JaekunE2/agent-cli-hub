'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./chat-session-fixture');

async function check(browser, width) {
  const { app, data } = await fixture();
  const page = await browser.newPage({ viewport: { width, height: 720 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5500);
  const feed = page.locator('.chat-scroll');
  const poll = () => feed.evaluate(el => el._triggerPoll());
  const open = id => page.evaluate(id => select({kind:'term', id}, 'chat'), id);
  const place = px => feed.evaluate(async (el, px) => {
    el.scrollTop = el.scrollHeight - el.clientHeight - px;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return el.scrollTop;
  }, px);
  try {
    await page.goto(app.url + '/?t=fixture&open=t:2&tab=chat');
    await page.locator('.chat-live-pre').waitFor();
    await page.locator('[data-edit-mi]').first().evaluate(el => el.click());
    const editor = page.locator('.msg-edit-box textarea');
    await editor.fill('아직 수정 중입니다');
    data.rev++;
    data.messages.push({ role:'assistant', text:'편집 중 새 응답' });
    await poll();
    assert.equal(await editor.inputValue(), '아직 수정 중입니다');
    await editor.press('Escape');
    await editor.waitFor({state:'detached'});
    await poll();
    const first = page.locator('.msg.user .msg-body').first();
    await first.evaluate(el => {
      window.firstBody = el;
      const range = document.createRange();
      range.setStart(el.firstChild, 0);
      range.setEnd(el.firstChild, 127);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    data.messages.push({ role:'assistant', text:'복사 중 새 응답' });
    await poll();
    assert.equal(await page.evaluate(() => getSelection().toString().length), 127);
    await page.evaluate(() => getSelection().removeAllRanges());
    await place(0);
    await poll();
    data.rev++;
    await poll();
    assert.ok(await first.evaluate(el => el === window.firstBody));
    const top = await place(112);
    for (let i = 1; i <= 3; i++) data.messages.push({ role:'assistant', text:'답변 ' + i });
    await poll();
    assert.equal(await feed.evaluate(el => el.scrollTop), top);
    const chip = page.locator('.chat-shell .chat-conn-bar .scroll-bottom-btn');
    assert.match(await chip.innerText(), /새 응답 3/);
    await chip.click();
    await page.locator('#chatMsgsHost').getByText('답변 3', {exact:true}).waitFor();
    assert.ok(await first.evaluate(el => el === window.firstBody));
    // A reader's pointer press ends automatic alignment to the first unread reply.
    await page.locator('.msg.assistant:focus').getByText('답변 1', {exact:true}).click();
    const read = await place(364);
    assert.ok(Math.abs(await feed.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)-364)<2);
    await open('1');
    await page.locator('#chatMsgsHost').getByText('other', {exact:true}).waitFor();
    await open('2');
    await page.locator('.chat-live-pre').waitFor();
    await poll();
    assert.ok(Math.abs(await feed.evaluate(el => el.scrollTop) - read) < 2, 'restore reading position');
    data.line = 'terminal history '.repeat(120);
    await poll();
    const screen = page.locator('.chat-live-pre');
    await screen.evaluate(el => { el.scrollTop = 12; });
    data.line = 'updated terminal history '.repeat(80);
    await poll();
    assert.equal(await screen.evaluate(el => el.scrollTop), 12);
    assert.ok((await screen.innerText()).startsWith('terminal history '));
    await page.locator('[data-new-output]').evaluate(el => el.click());
    assert.ok((await screen.innerText()).startsWith('updated terminal history '));
    assert.equal(await screen.evaluate(el => ChatFeed.atEnd(el)), true);
    await place(112);
    await poll();
    await chip.waitFor({state:'visible'});
    assert.match(await chip.innerText(),/작업 중/);
    await chip.click();
    await page.waitForFunction(()=>ChatFeed.atEnd(document.querySelector('.chat-shell .chat-scroll')),null,{timeout:2500});
    await poll();
    assert.equal(await feed.evaluate(el=>ChatFeed.atEnd(el)),true,'작업 중 버튼으로 최하단 이동');
    let requests = 0;
    page.on('request', req => { if (/\/api\/(transcript|term\/read)\?/.test(req.url())) requests++; });
    await page.waitForTimeout(2150);
    assert.ok(requests <= 4, 'excess reads ' + requests);
    assert.deepEqual(errors, []);
    console.log('PASS edit, copy, incremental DOM, reading position, unread, requests', width, requests);
  } finally { await page.close(); await app.close(); }
}
(async () => {
  const browser = await chromium.launch({args:['--disable-gpu']});
  try { for (const width of [1200, 390, 320]) await check(browser, width); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
