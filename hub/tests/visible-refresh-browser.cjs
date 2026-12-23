'use strict';
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');

(async () => {
  const app = await require('./browser-fixture')({list:()=>[], hidden:()=>new Set()});
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const p = await browser.newPage({viewport:{width:390,height:760}});
    p.setDefaultTimeout(6000);
    await p.route('**/hub-event-client.js*', r => r.fulfill({contentType:'text/javascript',
      body:'window.startHubEvents = events => {window.events = events;return () => true}'}));
    await p.goto(app.url);
    await p.waitForFunction(() => window.events?.gpu);
    await p.evaluate(() => select({kind:'recent',id:state.recent[0].sessionId},'chat'));
    await p.getByText('History displayed').first().waitFor();
    const counts = await p.evaluate(async () => {
      state.transcriptEvents = true;
      const calls = [0,0,0,0];
      refreshGpu = async () => { calls[0]++; };
      refreshRecent = async () => { calls[1]++; };
      refreshResearch = async () => { calls[2]++; };
      const paint = renderSide;
      renderSide = (...args) => { calls[3]++; paint(...args); };
      for (let i=0; i<10; i++) {
        events.gpu(); events.recent(); refreshVisibleFeed('research'); queueHubPaint(true);
      }
      await new Promise(requestAnimationFrame);
      const closed = calls.slice();
      setSidebarOpen(true);
      setSidebarOpen(false);
      return [closed,calls];
    });
    assert.deepEqual(counts, [[0,0,0,0],[1,1,1,1]]);
    let reads = 0;
    p.on('request', r => { if (new URL(r.url()).pathname === '/api/transcript') reads++; });
    const hide = hidden => p.evaluate(async hidden => {
      const el = document.querySelector('.chat-scroll');
      el.style.display = hidden ? 'none' : '';
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      if (hidden) await el._triggerPoll();
    },hidden);
    await hide(true);
    assert.equal(reads,0);
    await Promise.all([p.waitForResponse('**/api/transcript?*'),hide(false)]);
    assert.equal(reads,1);
    console.log('PASS hidden and resumed sidebar, GPU, history, research and chat', counts);
  } finally { await browser.close(); await app.close(); }
})().catch(e => {console.error(e); process.exitCode=1;});
