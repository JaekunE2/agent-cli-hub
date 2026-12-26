'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const app = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() });
  const b = await chromium.launch({ args: ['--disable-gpu'] });
  try {
    const p = await b.newPage({ viewport: { width: 360, height: 780 } });
    p.setDefaultTimeout(5000);
    let reads = 0, writes = 0, release;
    const slow = new Promise(resolve => { release = resolve; });
    await p.route('**/api/term/chat-queue**', async route => {
      if (route.request().method() !== 'GET') writes++;
      const n = ++reads;
      if (n === 3) await slow;
      const items = n === 3 || n > 4 ? [] : [{
        id: 'q', state: n < 3 ? 'queued' : 'uncertain', editable: true, text: n < 3 ? 'hello' : 'edited'
      }];
      await route.fulfill({ json: { live: true, items, receipts: n === 5 ? [{id:'q',state:'confirmed'}] : [] } });
    });
    await p.goto(app.url);
    await p.waitForFunction(() => booted);
    await p.evaluate(() => {
      const root = document.body.appendChild(document.createElement('div'));
      const host = document.body.appendChild(document.createElement('div'));
      host.innerHTML = '<div id="chatLiveHost"></div>';
      host._liveChatHints = [{termId:'51', queueId:'q', text:'hello'}];
      host._triggerPoll = () => probe.polls++;
      const sync = mountChatQueue(root, host);
      window.probe = { root, host, sync, polls: 0, changes: 0 };
      sync({ id: '51', queuedChatCount: 1, queuedChatState: 'queued' });
    });
    await p.waitForFunction(() => probe.host.querySelector('.pending-line'));
    assert.equal(await p.locator('[data-queue-id]').count(), 0);
    await p.evaluate(() => {
      probe.root.openQueue();
      if (!probe.root.querySelector('[data-queue-id]')) throw Error('missing cached queue');
      new MutationObserver(r => probe.changes += r.length).observe(probe.root, {
        subtree: true, childList: true, attributes: true, characterData: true
      });
    });
    await p.waitForFunction(() => performance.getEntriesByType('resource').filter(e => e.name.includes('chat-queue?term=51')).length >= 2);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    assert.deepEqual(await p.evaluate(() => [probe.polls, probe.changes]), [0, 0]);
    await p.evaluate(() => {
      probe.root.openQueue();
      for (const state of ['submitting', 'uncertain']) {
        probe.sync({ id: '51', queuedChatCount: 1, queuedChatState: state });
      }
    });
    release();
    await p.waitForFunction(() => probe.root.querySelector('[data-state=uncertain]'));
    assert.deepEqual([reads, writes, await p.evaluate(() => probe.polls)], [4, 0, 0]);
    assert.equal(await p.evaluate(() => probe.host.querySelector('.msg-body').textContent), 'edited');
    assert.ok(await p.evaluate(() => probe.host.querySelector('.msg-meta').textContent.includes(chatQueueLabels.uncertain)));
    await p.evaluate(() => probe.root.openQueue());
    await p.waitForFunction(() => probe.polls === 1);
    assert.equal(await p.evaluate(() => probe.host._liveChatHints[0].queueId), undefined);
    console.log('PASS queue refresh coalesced with no extra chat read or send');
  } finally { await b.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
