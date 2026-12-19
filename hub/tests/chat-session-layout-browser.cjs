'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./chat-session-fixture');

(async () => {
  const { app, data } = await fixture();
  const browser = await chromium.launch({args:['--disable-gpu']});
  const page = await browser.newPage({viewport:{width:1440,height:780}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  const open = async (id, tab) => {
    await page.evaluate(([id, tab]) => select({ kind:'term', id }, tab), [id, tab]);
    await page.locator('#chatMsgsHost .msg.user').waitFor();
  };
  const hasTerm = () => page.evaluate(() => ACH_DOCK.sessionPanes().includes('term'));
  try {
    const item = { kind:'image', path:'sample.png', name:'sample.png', ext:'png', main:true };
    data.items = [item];
    await page.goto(app.url + '/?t=fixture&open=t:2&tab=chat');
    const prompt = page.locator('[data-chat-prompt]');
    await prompt.fill('보내지 않은 초안');
    const tools = page.locator('details.toolgrp').first();
    await tools.evaluate(el => { el.open = true; });
    await page.evaluate(it => ACH_PREVIEW.openArtifact(currentSessionId(), it), item);
    const picker = page.locator('[data-pv-pick]');
    await picker.waitFor();
    await open('1', 'split');
    assert.equal(await prompt.inputValue(), '');
    assert.equal(await picker.isVisible(), false);
    assert.equal(await hasTerm(), true);
    await open('2');
    assert.equal(await prompt.inputValue(), '보내지 않은 초안');
    assert.ok(await tools.evaluate(el => el.open));
    assert.equal(await hasTerm(), false);
    await picker.waitFor();
    assert.equal(await picker.inputValue(), 'art:sample.png');
    await page.locator('[data-pv-close]').click();
    await open('1');
    assert.equal(await hasTerm(), true);
    await open('2');
    assert.equal(await picker.isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('PASS session drafts, dock and artifact restoration');
  } finally { await browser.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
