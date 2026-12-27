'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const {app} = await require('./chat-session-fixture')();
  const b = await chromium.launch({args:['--disable-gpu']});
  let release;
  try {
    const p = await b.newPage();
    p.setDefaultTimeout(6000);
    const a = 'aaaaaaaa-bbbb-cccc-dddd-000000000002', other = a.slice(0,-1)+'1';
    const t = {id:'2', startedAt:1000, exited:null, sessionId:a, agent:'codex'};
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.route('**/api/overview*', r => r.fulfill({json:{terms:[t]}}));
    const held = new Promise(done => release = done);
    await p.route('**/api/term/send', async r => {
      await held;
      await r.fulfill({json:{ok:true}});
    });
    const input = p.locator('#tin');
    const select = async id => {
      t.sessionId = id;
      await p.evaluate(() => refreshOverview());
      return input.inputValue();
    };
    await p.goto(app.url+'/?open=t:2&tab=term');
    if (!await input.isVisible()) await p.click('#tDockToggle');
    await input.fill('private A');
    assert.equal(await select(other), '');
    await input.fill('private B');
    assert.equal(await select(a), 'private A');
    await input.fill('same');
    const sending = p.waitForRequest('**/api/term/send');
    await input.press('Enter');
    const body = (await sending).postDataJSON();
    assert.equal(body.expectedSessionId, a);
    assert.equal(body.expectedStartedAt, 1000);
    assert.equal(await select(other), 'private B');
    await input.fill('same');
    release();
    await p.waitForSelector('#tsend:enabled');
    assert.equal(await input.inputValue(), 'same');
    assert.deepEqual(await p.evaluate(ids=>ids.map(promptHistoryList),[a,other]), [['same'],[]]);
    assert.equal(await select(a), '');
    assert.equal(await select(other), 'same');
    t.startedAt++;
    assert.equal(await select(null), '');
    await input.fill('first instance');
    t.startedAt++;
    assert.equal(await select(null), '');
    await input.fill('pending');
    assert.equal(await select(a), 'pending');
    await p.reload();
    assert.equal(await input.inputValue(), 'pending');
    assert.deepEqual(errors, []);
    console.log('PASS terminal drafts, sent history and delayed reply isolation');
  } finally { release?.(); await b.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
