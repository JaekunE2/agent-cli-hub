'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./chat-session-fixture');

async function check(cold) {
  const { app, data } = await fixture();
  const browser = await chromium.launch({ args:['--disable-gpu'] });
  const page = await browser.newPage({ viewport:{width:390, height:720} });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  const add = n => {
    for (let i=0; i<n; i++) data.messages.push({role:'assistant', text:'답변 ' + data.messages.length});
    data.rev++;
  };
  const open = id => page.evaluate(id => select({kind:'term', id}, 'chat'), id);
  try {
    add(220);
    await page.goto(app.url + '/?t=fixture&open=t:2&tab=chat');
    const feed = page.locator('.chat-scroll');
    await page.locator('.chat-live-pre').waitFor();
    assert.equal(await feed.locator('[data-gi]').count(), 120);
    const row = feed.locator('[data-gi="181"]');
    const offset = el => el.getBoundingClientRect().top - el.closest('.chat-scroll').getBoundingClientRect().top;
    await row.evaluate(el => el.scrollIntoView({block:'start'}));
    await page.waitForFunction(() => !document.querySelector('.chat-bottom-float').hidden);
    const before = await row.evaluate(offset);
    const latest = page.locator('.chat-shell .chat-conn-bar .scroll-bottom-btn');
    for (let round=1; round<=20; round++) {
      await open('1');
      await page.getByText('other',{exact:true}).waitFor();
      if (cold) await page.evaluate(() => chatTranscriptCache.clear());
      add(160);
      await open('2');
      await page.locator('.chat-live-pre').waitFor();
      await page.waitForFunction(n=>document.querySelector('.chat-scroll')._chatTranscriptEnd===n,data.messages.length);
      assert.equal(await row.count(), 1, 'lost saved row at turn '+round);
      assert.ok(Math.abs(await row.evaluate(offset) - before) < 2);
      if (round===1) assert.match(await latest.innerText(), /새 응답 160/);
      else if(cold) assert.equal(await feed.locator('[data-gi]').count(),80);
      else assert.ok(await feed.locator('[data-gi]').count()<=320);
    }
    const input=page.locator('[data-chat-prompt]:visible').first();
    await input.fill('남아야 할 초안');
    add(1);
    await feed.evaluate(el=>el._refreshSession());
    assert.ok(Math.abs(await row.evaluate(offset) - before) < 2);
    await latest.click();
    await feed.locator('[data-gi="'+(data.messages.length-1)+'"]').waitFor();
    assert.equal(await input.inputValue(),'남아야 할 초안');
    assert.deepEqual(errors, []);
    console.log('PASS 20 returns',cold?'evicted':'warm');
  } finally { await browser.close(); await app.close(); }
}
check(true).then(()=>check(false)).catch(e=>{console.error(e);process.exitCode=1});
