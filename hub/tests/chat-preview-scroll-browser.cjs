'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  let rev = 1, artifactRequests = 0, artifactResponse = 'visible';
  const sessionId = 'aaaaaaaa-bbbb-cccc-dddd-000000000002';
  const term = { id: '2', sessionId, title: 'Fixture', agent: 'codex', exited: null, status: 'busy' };
  const messages = [
    { role: 'assistant', text: 'Earlier result\n\n'.repeat(20) + 'Saved result.csv.' },
    { role: 'user', text: 'Keep working' },
  ];
  const item = { name: 'result.csv', path: 'result.csv', kind: 'text', ext: 'csv', size: 9 };
  const app = await fixture({ list: () => [], hidden: () => new Set() }, async (url, req, res) => {
    const json = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); return true; };
    if (url.pathname === '/api/overview') return json({ terms: [term], consoles: [], live: [] });
    if (url.pathname === '/api/transcript') return json({ messages, rev, size: 2, total: 2 });
    if (url.pathname === '/api/term/read') return json({ ok: true, status: 'busy', lines: ['Working on it'] });
    if (url.pathname === '/api/artifacts') {
      artifactRequests++;
      await new Promise(resolve => setTimeout(resolve, 250));
      if (artifactResponse === 'error') res.statusCode = 503;
      return json({ items: artifactResponse === 'visible' ? [item] : [] });
    }
    return false;
  });
  let browser;
  try {
    browser = await chromium.launch({args:['--disable-gpu']});
    for (const width of [440, 1200]) {
      artifactResponse = 'visible';
      const page = await browser.newPage({ viewport: { width, height: 640 } });
      await page.addInitScript(() => localStorage.setItem('ach.chatLiveScreen', '0'));
      await page.goto(app.url + '/?t=fixture&open=t:2&tab=chat');
      const card = page.locator('.chat-result-card');
      await card.waitFor();
      // Measure refreshes after the initial message entrance animation finishes.
      await page.locator('.msg[data-gi].hub-msg-enter').first().waitFor({state:'detached'});
      // Mark the existing node to verify background updates preserve the card itself.
      await card.evaluate(el => { el.dataset.testOriginal = '1'; el.open = false; });
      for (let round = 0; round < 3; round++) {
        artifactResponse = round === 1 ? 'error' : 'visible';
        const before = artifactRequests;
        rev++;
        const result = await page.evaluate(async doPoll => {
          const scroll = document.querySelector('.chat-scroll');
          const userTop = () => scroll.querySelector('.msg.user[data-gi]').getBoundingClientRect().top;
          scroll.scrollTop = scroll.scrollHeight;
          const top = userTop();
          const samples = [];
          const timer = setInterval(() => samples.push(Math.abs(userTop() - top)), 16);
          try {
            if (doPoll) await scroll._triggerPoll();
            // The event-free fallback can wait four seconds for the next transcript poll.
            await new Promise(resolve => setTimeout(resolve, doPoll ? 420 : 4650));
          } finally { clearInterval(timer); }
          return Math.max(...samples);
        }, round < 2);
        assert.ok(artifactRequests > before, 'changed transcript requested artifact refresh');
        assert.ok(result <= 1, `Chat moved ${result}px at viewport ${width}px`);
        assert.equal(await card.getAttribute('data-test-original'), '1');
        assert.equal(await card.evaluate(el => el.open), false);
      }
      artifactResponse = 'removed';
      rev++;
      await page.evaluate(() => document.querySelector('.chat-scroll')._triggerPoll());
      await card.waitFor({ state: 'detached' });
      await page.close();
    }
    console.log('PASS artifact previews and chat scroll stay stable over six active chat refreshes');
  } finally { await browser?.close(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
