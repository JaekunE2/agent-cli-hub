'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  const errors = [], writes = [];
  let logs = 0, files = 0;
  const app = await fixture({ list: () => [], hidden: () => new Set() }, async (url, req, res) => {
    const reply = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
      return true;
    };
    const path = url.pathname;
    if (path === '/api/term/read') return reply({ ok:true, id:url.searchParams.get('id'), lines:[] });
    if (path === '/api/term/send') {
      const { id } = await require('node:stream/consumers').json(req);
      const fail = id === '2' && !writes.includes(id);
      writes.push(id);
      return reply(fail ? { ok:false, error:'실패한 세션', delivery:'not-sent' } : { ok:true });
    }
    if (path === '/api/apps/demo') return reply({ app: { id:'demo', name:'Demo', type:'report', status:'running' } });
    if (path === '/api/apps/demo/runs') return reply({ running:true, runs: [{ status:'running', stdout:'test-log-' + ++logs }] });
    if (path === '/api/apps/demo/files') return ++files === 1 ? reply({ error:'파일 조회 실패' },503) : reply({ data:[] });
    return false;
  });
  let browser;
  try {
    browser = await chromium.launch({args:['--disable-gpu']});
    const page = await browser.newPage({ serviceWorkers:'block', viewport: { width: 390, height: 844 } });
    await page.route('**/*',r=>new URL(r.request().url()).origin===app.url?r.continue():r.abort());
    page.setDefaultTimeout(6500);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(app.url + '/?t=fixture');
    await page.waitForFunction(() => booted && state.terms.length);
    assert.equal(await page.evaluate(() => {
      for (let i = 0; i < 6; i++) window.showToast('toast-' + i);
      return document.querySelectorAll('#toastHost .toast-item').length;
    }), 4);
    await page.evaluate(() => openCompareDrawer());
    const prompt = page.locator('[data-cmp-prompt]'), two = page.locator('[data-cmp-term="2"]');
    const send = page.locator('[data-cmp-send]'), status = page.locator('[data-cmp-status]');
    await prompt.fill('실패 테스트');
    await two.uncheck();
    assert.equal(await prompt.inputValue(), '실패 테스트');
    assert.equal(await two.isChecked(), false);
    await two.check();
    await send.click();
    await page.locator('.pg-card:has([data-cmp-open="2"]) [data-cmp-note]').filter({hasText:'실패한 세션'}).waitFor();
    assert.deepEqual(writes.sort(), ['1', '2']);
    assert.equal(await prompt.inputValue(), '실패 테스트');
    await status.filter({hasText:'미전송 1'}).waitFor();
    assert.match(await status.innerText(), /전달 완료 1/);
    await send.click();
    await status.filter({hasText:/^전달 완료 1$/}).waitFor();
    assert.deepEqual(writes, ['1', '2', '2']);
    await page.keyboard.press('Escape');
    await page.evaluate(() => select({ kind:'apps', id:'demo' }));
    await page.getByText('test-log-2').waitFor();
    await page.click('[data-apptab="data"]');
    await page.getByText(/파일 조회 실패/).waitFor();
    await page.getByRole('button', { name: '다시 시도' }).click();
    await page.getByText('저장된 데이터(JSON) 파일이 없습니다.').waitFor();
    assert.equal(files, 2);
    assert.deepEqual(errors, []);
    console.log('PASS partial failure, app log refresh and app error feedback');
  } finally { await browser?.close(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
