'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  const term = { id: '77', sessionId: 'aaaaaaaa-bbbb-cccc-dddd-000000000077', title: 'Fixture',
    agent: 'agy', status: 'busy', exited: null, cols: 90, rows: 30 };
  const old = { role: 'user', text: 'repeat', ts: '2020-01-01T00:00:00Z' };
  const wrapped = 'Read the original text from the UTF-8 file.';
  let messages, rev, writes;
  const app = await fixture({ list: () => [], hidden: () => new Set() }, async (url, req, res) => {
    const json = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); return true; };
    if (url.pathname === '/api/overview') return json({ terms: [term], live: [], consoles: [] });
    if (url.pathname === '/api/transcript') return json({ messages, rev, base: 50, size: messages.length, total: 50 + messages.length });
    if (url.pathname === '/api/term/read') return json({ ok: true, status: term.status, lines: ['Terminal fixture'] });
    if (url.pathname !== '/api/term/send') return false;
    let body = '';
    for await (const chunk of req) body += chunk;
    const write = JSON.parse(body);
    writes.push(write);
    return json({ ok: true, submittedText: write.text === 'original' ? wrapped : write.text });
  });
  let browser;
  try {
    browser = await chromium.launch();
    for (const agent of ['agy', 'codex', 'claude']) {
      Object.assign(term, { agent, status: 'busy' });
      messages = [old]; rev = 1; writes = [];
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(app.url + '/?t=fixture&open=t:77&tab=chat');
      await page.locator('.msg.user[data-gi="50"]').waitFor();
      const pending = page.locator('.msg.user.msg-pending');
      const rows = pending.locator('.msg-body');
      const poll = () => page.evaluate(() => document.querySelector('.chat-scroll')._triggerPoll());
      for (const [index, text] of ['repeat', 'repeat', 'original'].entries()) {
        await page.locator('[data-chat-prompt]:visible').fill(text);
        await page.locator('.chat-send-btn:visible').tap();
        await rows.nth(index).waitFor();
      }
      assert.equal(await pending.count(), 1);
      assert.deepEqual(await rows.allTextContents(), ['repeat', 'repeat', 'original']);
      assert.deepEqual(writes.map(write => write.text), ['repeat', 'repeat', 'original']);
      const confirm = async text => {
        messages.push({ role: 'user', text, ts: new Date().toISOString() });
        rev++;
        await poll();
      };
      await confirm('repeat');
      assert.deepEqual(await rows.allTextContents(), ['repeat', 'original']);
      await poll();
      assert.deepEqual(await rows.allTextContents(), ['repeat', 'original']);
      await confirm('repeat');
      assert.deepEqual(await rows.allTextContents(), ['original']);
      term.status = 'idle';
      await page.evaluate(() => { document.querySelector('.chat-scroll')._liveChatHints[0].until = 0; });
      for (let i = 0; i < 3; i++) await poll();
      assert.deepEqual(await rows.allTextContents(), ['original']);
      assert.equal(await pending.locator('.msg-meta').textContent(), '대화 기록 반영 대기 중');
      await confirm(wrapped);
      assert.equal(await pending.count(), 0);
      if (agent === 'agy') {
        for (const [index, text] of ['First combined prompt', 'Second combined prompt'].entries()) {
          await page.locator('[data-chat-prompt]:visible').fill(text);
          await page.locator('.chat-send-btn:visible').tap();
          await rows.nth(index).waitFor();
        }
        await confirm('/plan /plan First combined prompt\nSecond combined prompt');
        assert.equal(await pending.count(), 0);
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('PASS pending messages remain visible and reconcile once each for AGY, Codex, and Claude');
  } finally { await browser?.close(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
