'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  const chat = { id:'gemini-fixture', model:'test', account:'demo', cwd:'D:\\demo',
    messages:Array.from({length:140}, (_, i) => ({ role:i%2 ? 'assistant':'user', text:'내용 ' + i })) };
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const app = await fixture({list:()=>[],hidden:()=>new Set()}, async (url, req, res) => {
    if (url.pathname !== '/api/gemini-chat') return false;
    if (req.method === 'POST') {
      await hold;
      chat.messages.push({role:'user',text:'새 요청'}, {role:'assistant',text:'최신 답변'});
    }
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(url.searchParams.has('account') ? {models:[]} : chat));
    return true;
  });
  const browser = await chromium.launch({args:['--disable-gpu']});
  const page = await browser.newPage({viewport:{width:390,height:720}});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(app.url);
    await page.evaluate(id => select({kind:'gemini',id}), chat.id);
    const rows = page.locator('[data-gemini-messages] .msg');
    assert.equal(await rows.count(), 120);
    await page.locator('[data-gemini-older]').click();
    assert.equal(await rows.count(), 140);
    const input = page.locator('.chat-reply-in textarea');
    await input.fill('새 요청');
    await input.press('Enter');
    await page.locator('.msg-pending').waitFor();
    const scroll = page.locator('.chat-scroll');
    await scroll.evaluate(el => { el.scrollTop = 340; });
    await rows.nth(3).evaluate(el => getSelection().selectAllChildren(el));
    release();
    await page.locator('[data-gemini-status]').waitFor({state:'hidden'});
    assert.match(await page.evaluate(() => getSelection().toString()), /내용 3/);
    await page.evaluate(() => getSelection().removeAllRanges());
    await page.getByText('최신 답변', {exact:true}).waitFor();
    assert.equal(await scroll.evaluate(el => el.scrollTop), 340);
    await page.locator('.chat-conn-bar').getByText(/새 응답 1/).click();
    assert.ok(await scroll.evaluate(el => ChatFeed.atEnd(el)));
    assert.deepEqual(errors, []);
    console.log('PASS Gemini paged history, selection and new reply');
  } finally { release(); await browser.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
