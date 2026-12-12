'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  const errors = [], writes = [];
  let logs = 0;
  const app = await fixture({ list: () => [], hidden: () => new Set() }, async (url, req, res) => {
    const reply = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
      return true;
    };
    if (url.pathname === '/api/term/send') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const { id } = JSON.parse(raw);
      writes.push(id);
      return reply(id === '1' ? { ok: true } : { ok: false, error: '실패한 세션', delivery:'not-sent' });
    }
    if (url.pathname === '/api/apps') return reply({ apps: [{ id: 'demo', name: 'Demo', type: 'report', status: 'running' }] });
    if (url.pathname === '/api/apps/demo/runs') return reply({ runs: [{ status: 'running', stdout: 'test-log-' + ++logs }] });
    if (url.pathname === '/api/apps/demo/files') return reply({ error: '파일 조회 실패' }, 503);
    return false;
  });
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(6500);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(app.url + '/?t=fixture');
    await page.waitForFunction(() => booted && state.terms.length);
    assert.equal(await page.evaluate(() => {
      for (let i = 0; i < 6; i++) window.showToast('toast-' + i);
      return document.querySelectorAll('#toastHost .toast-item').length;
    }), 4);
    await page.evaluate(() => HUB_OPS.openMultiMonitor());
    await page.click('[data-mm-tab="compare"]');
    await page.fill('#mmComparePrompt', '실패 테스트');
    await page.click('[data-mm-toggle="1"]');
    assert.equal(await page.inputValue('#mmComparePrompt'), '실패 테스트');
    assert.equal(await page.isChecked('[data-mm-toggle="2"]'),false);
    await page.click('[data-mm-toggle="2"]');
    await page.click('[data-mm-broadcast]');
    await page.getByText(/t:2 · 실패한 세션/).waitFor();
    assert.deepEqual(writes.sort(), ['1', '2']);
    assert.equal(await page.inputValue('#mmComparePrompt'), '실패 테스트');
    assert.match(await page.textContent('[data-mm-broadcast]'), /1곳/);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { state.sel = { kind: 'apps' }; return viewApps('demo'); });
    await page.getByText('test-log-2').waitFor();
    await page.click('[data-apptab="data"]');
    await page.getByText(/파일 조회 실패/).waitFor();
    await page.getByRole('button', { name: '다시 시도' }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS partial failure, app log refresh and app error feedback');
  } finally { await browser?.close(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
