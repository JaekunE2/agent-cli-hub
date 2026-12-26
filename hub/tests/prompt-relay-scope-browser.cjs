'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const { app } = await require('./chat-session-fixture')();
  let browser;
  try {
    browser = await chromium.launch({ args:['--disable-gpu'] });
    const p = await browser.newPage();
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.addInitScript(() => {
      const relay = new URL(location.href).searchParams.get('relay');
      if (relay) window.HUB_RELAY_BASE = '/h/' + relay;
    });
    const chat = p.locator('[data-chat-prompt]:visible').first(), term = p.locator('#tin');
    async function open(relay) {
      await p.goto(app.url + '/?open=t:2&tab=split&relay=' + relay);
      await chat.waitFor();
      if (!await term.isVisible()) await p.click('#tDockToggle');
      await term.waitFor();
      assert.equal(await p.evaluate(() => hubRelayPrefix), relay ? '/h/' + relay : '');
      return [await chat.inputValue(), await term.inputValue()];
    }
    await open('alpha');
    await p.evaluate(() => {
      HUB_UX.seen.set('example', 71);
      savePromptDraft('handoff', 'alpha transfer');
      const input = document.createElement('textarea');
      bindPromptHistory(input, state.terms.find(t => t.id === '2').sessionId).sent('alpha history');
    });
    await chat.fill('alpha chat');
    await term.fill('alpha terminal');
    const readAPI = () => p.evaluate(() => {
      const input = document.createElement('textarea');
      bindPromptHistory(input, 'handoff');
      return [input.value, HUB_UX.seen.get('example')];
    });
    assert.deepEqual(await open('beta'), ['', '']);
    assert.deepEqual(await readAPI(), ['', -1]);
    await term.press('ArrowUp');
    assert.equal(await term.inputValue(), '');
    await chat.fill('beta chat');
    await term.fill('beta terminal');
    assert.deepEqual(await open(''), ['', '']);
    await term.fill('local only');
    assert.deepEqual(await open('alpha'), ['alpha chat', 'alpha terminal']);
    assert.deepEqual(await readAPI(), ['alpha transfer', 71]);
    await term.press('ArrowUp');
    assert.equal(await term.inputValue(), 'alpha history');
    await term.press('ArrowDown');
    assert.equal(await term.inputValue(), 'alpha terminal');
    assert.deepEqual(await open('beta'), ['beta chat', 'beta terminal']);
    assert.deepEqual(await open(''), ['', 'local only']);
    assert.deepEqual(errors, []);
    console.log('PASS chat and terminal drafts and recalls stay on their own hub');
  } finally {
    await browser?.close();
    await app.close();
  }
})().catch(e => {console.error(e); process.exitCode = 1;});
