'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./chat-session-fixture');

(async () => {
  const { app, data } = await fixture();
  data.events = require('../hub-events').createHubEvents();
  const browser = await chromium.launch({ args:['--disable-gpu'] });
  const page = await browser.newPage();
  const calls = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (path === '/api/transcript' || path === '/api/term/read') calls.push(path);
  });
  page.setDefaultTimeout(5200);
  try {
    await page.goto(app.url + '/?t=fixture&open=t:2&tab=chat');
    await page.waitForFunction(() => state.chatEventsOnline?.());
    await page.locator('.chat-live-pre').waitFor();
    const sessionId = await page.evaluate(async () => {
      await document.querySelector('.chat-scroll')._triggerPoll();
      return currentSessionId();
    });
    calls.length = 0;
    data.events.publish('transcript', {sessionId:'other'});
    await page.waitForTimeout(2150);
    assert.deepEqual(calls, [], 'No traffic during a quiet turn or updates to another chat');
    data.messages.push({role:'assistant', text:'이벤트로 수신한 메시지'});
    const start = performance.now();
    for (let i=0; i<20; i++) data.events.publish('transcript', {sessionId});
    await page.getByText('이벤트로 수신한 메시지', {exact:true}).waitFor({timeout:1600});
    const elapsed = performance.now()-start;
    assert.ok(elapsed<750, 'First burst took '+Math.round(elapsed)+' ms');
    await page.waitForTimeout(900);
    assert.deepEqual(calls, ['/api/transcript','/api/term/read']);
    calls.length = 0;
    for(let i=0;i<10;i++){
      data.events.publish('transcript',{sessionId});
      await page.waitForTimeout(40);
    }
    assert.equal(calls.filter(p=>p==='/api/transcript').length,1);
    await page.waitForTimeout(650);
    assert.equal(calls.filter(p=>p==='/api/transcript').length,2);
    console.log('First burst to visible message:',Math.round(elapsed),'ms');
    assert.deepEqual(errors, []);
    console.log('PASS no idle reads for 2.15s, 20 updates coalesced into 1 transcript and 1 terminal read');
  } finally {
    await browser.close();
    await app.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
