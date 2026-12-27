'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./chat-session-fixture');

async function check(browser, width) {
  const {app, data} = await fixture();
  const page = await browser.newPage({viewport:{width,height:720}});
  page.setDefaultTimeout(6000);
  const position = () => page.evaluate(() => ['#chatMsgsHost .msg.assistant .msg-bubble','[data-chat-prompt]']
    .map(sel => document.querySelector(sel).getBoundingClientRect().top));
  const elapsed = () => page.locator('[data-live-elapsed]').evaluate(el => parseFloat(el.textContent));
  const prompt = page.locator('[data-chat-prompt]');
  const gitRequests=[];
  page.on('request',r=>{ if(r.url().includes('/api/git/review?')) gitRequests.push(r.url()); });
  const poll = () => page.evaluate(() => {
    HUB_UX.invalidateGit('D:\\demo');
    return document.querySelector('.chat-scroll')._triggerPoll();
  });
  const open = id => page.evaluate(id => select({kind:'term',id}, 'chat'), id);
  let release;
  try {
    await page.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
    await page.addStyleTag({content:'.chat-split{max-width:480px!important}*{animation:none!important;transition:none!important}'});
    await prompt.waitFor();
    await page.locator('#chatMsgsHost .msg.assistant .msg-bubble').first().waitFor();
    await page.waitForFunction(() => parseFloat(document.querySelector('[data-live-elapsed]')?.textContent)>0);
    const before = await position();
    const since = await elapsed();
    data.git = new Promise(r => release = r);
    data.rev++;
    await poll();
    assert.deepEqual(gitRequests,[]);
    assert.ok(await prompt.isVisible());
    assert.deepEqual(await position(), before);
    release();
    await open('1');
    await page.locator('#chatMsgsHost').getByText('other',{exact:true}).waitFor();
    data.live = new Promise(r => release = r);
    await open('2');
    await prompt.waitFor();
    await page.locator('#chatMsgsHost .msg.assistant .msg-bubble').first().waitFor();
    assert.deepEqual(await position(), before);
    release();
    await page.locator('.chat-live-pre').waitFor();
    assert.ok(await elapsed() >= since);
    assert.deepEqual(await position(), before);
    data.line = 'read_file ' + 'very-long-'.repeat(9) + 'name.py';
    data.checkpoints = [];
    data.rev++;
    await poll();
    assert.deepEqual(gitRequests,[]);
    assert.match(await page.locator('[data-live-action]').textContent(),/very-long/);
    assert.deepEqual(await position(), before);
    console.log('PASS stable chat, width',width);
  } finally {
    release?.();
    await page.close();
    await app.close();
  }
}

(async () => {
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [1200,390,320]) await check(browser, width);
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode=1;});
