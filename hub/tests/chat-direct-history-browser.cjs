'use strict';

const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  const sessionId = 'aaaaaaaa-bbbb-cccc-dddd-000000000002';
  const term = { id: '2', sessionId, title: 'Fixture', agent: 'codex', exited: null };
  const start = Date.parse('2026-12-08T00:00:00Z');
  const messages = Array.from({ length: 121 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user', text: `Message ${i}`, ts: new Date(start + i * 3600000).toISOString(),
  }));
  messages[118].text='[허브 협업 결과 · 주 AI 판단 요청]\n<iframe>검토 원문</iframe>';
  const call = (name, afterIndex, hours) => ({
    id: `dc-${name}`, status: 'done', agent: 'codex', question: name, reply: `Reply to ${name}`,
    ts: start + hours * 3600000, afterIndex,
  });
  const directCalls = [call('old-anchor', 0, 0.25), call('old-time', -1, 0.5),
    call('latest-anchor', 120, 120.25), call('latest-time', -1, 120.5)];
  const app = await fixture({ list: () => [], hidden: () => new Set() }, (url, req, res) => {
    const json = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); return true; };
    if (url.pathname === '/api/overview') return json({ terms: [term], consoles: [], live: [] });
    if (url.pathname !== '/api/transcript') return false;
    const historical = url.searchParams.has('at');
    const base = historical ? 0 : Math.max(0, messages.length - Number(url.searchParams.get('limit') || 120));
    return json({ agent: 'codex', messages: messages.slice(base, historical ? 40 : undefined),
      total: messages.length, base, directCalls, directRev: 'fixture' });
  });
  let browser;
  try {
    browser = await chromium.launch({args:['--disable-gpu']});
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(app.url + '/?t=fixture&open=t:2&tab=chat');
    const card = name => page.locator(`.msg-direct-q[data-direct-id="dc-${name}"]`);
    await card('latest-anchor').waitFor({ timeout: 10000 });
    await card('latest-time').waitFor();
    const summary = page.locator('[data-gi="118"] details');
    assert.equal(await summary.evaluate(el=>el.open),false);
    await summary.locator('summary').click();
    assert.match(await summary.innerText(),/검토 원문/);
    assert.equal(await summary.locator('iframe').count(),0);
    assert.equal(await card('old-anchor').count(), 0);
    assert.equal(await card('old-time').count(), 0);

    await page.locator('[data-load-older]').evaluate(button => button.click());
    await card('old-anchor').waitFor();
    await card('old-time').waitFor();
    const order = () => page.locator('.msg[data-gi], .msg-direct-q').evaluateAll(el => el.map(node => node.dataset.directId || node.dataset.gi));
    const head = ['0', 'dc-old-anchor', 'dc-old-time', '1'];
    assert.deepEqual((await order()).slice(0,4), head);
    assert.deepEqual((await order()).slice(-3), ['120', 'dc-latest-anchor', 'dc-latest-time']);

    await page.evaluate(id => select({ kind: 'recent', id, at: 1 }, 'chat'), sessionId);
    const landed = page.locator('.msg-jump-flash[data-gi="1"]');
    await landed.getByText('Message 1', {exact:true}).waitFor();
    assert.ok(await landed.evaluate(el => Math.abs(el.getBoundingClientRect().top - el.closest('.chat-scroll').getBoundingClientRect().top) < 2));
    await card('old-anchor').waitFor();
    assert.deepEqual((await order()).slice(0,4), head);
    assert.equal(await card('latest-anchor').count(), 0);
    assert.equal(await card('latest-time').count(), 0);
    console.log('PASS direct call cards stay within the displayed transcript page');
  } finally { await browser?.close(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
