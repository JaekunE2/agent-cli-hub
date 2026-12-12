'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-review-settings-'));
  const store = require('../projects')(path.join(dir, 'projects.json'));
  const project = store.save({ name: 'Review settings', cwd: dir, goal: '', agent: 'codex', tasks: [], termIds: [] });
  const fixture = await require('./browser-fixture')(store, (url, _req, res) => {
    if (url.pathname !== '/api/local-llm/servers') return false;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(url.searchParams.has('model') ? { efforts: ['auto', 'high'] }
      : { servers: [{ id: 'fixture-server', label: 'Local fixture', models: ['qwen4:test'] }] }));
    return true;
  });
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(fixture.url + '/?t=fixture#projects:' + project.id + ':board');
    const open = async () => {
      await page.getByRole('button', { name: 'Project 메뉴', exact: true }).click();
      await page.getByRole('menuitem', { name: '프로젝트 검토 설정', exact: true }).click();
    };
    await open();
    const dialog = page.getByRole('dialog', { name: '프로젝트 검토 설정' });
    assert.equal(await dialog.locator('[name=reviewSource]').inputValue(), 'task');
    const route = dialog.locator('[data-review-route]');
    await dialog.locator('[name=reviewFallback]').check();
    assert.match(await route.innerText(), /자동 시도/);
    await dialog.locator('[name=reviewFallback]').uncheck();
    assert.match(await route.innerText(), /대체 검토 없이/);
    await dialog.getByRole('button', { name: '대체 검토 추가' }).click();
    const local = dialog.locator('[data-review-fallbacks] fieldset').first();
    await local.locator('[name=apiModel] option[value="qwen4:test"]').waitFor({ state: 'attached' });
    await local.locator('[name=apiModel]').selectOption('qwen4:test');
    await local.locator('summary').click();
    assert.equal(await local.locator('[name=apiServer]').isVisible(), false);
    assert.match(await local.locator('summary').textContent(), /Local fixture.*qwen4:test/);
    await local.locator('summary').focus();
    await page.keyboard.press('Enter');
    await local.locator('[name=apiServer]').waitFor();
    await dialog.getByRole('button', { name: '대체 검토 추가' }).click();
    const second = dialog.locator('[data-review-fallbacks] fieldset').nth(1);
    await second.locator('[name=agent]').selectOption('agy');
    await second.locator('[name=account] option[value="agy-b"]').waitFor({ state: 'attached' });
    await second.locator('[name=account]').selectOption('agy-b');
    assert.match(await route.innerText(), /한도 오류.*qwen4:test.*AGY/i);
    await second.getByRole('button', { name: '위로', exact: true }).click();
    assert.match(await route.innerText(), /한도 오류.*AGY.*qwen4:test/i);
    await dialog.getByRole('button', { name: '저장', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    const settings = store.list()[0].reviewSettings;
    assert.equal(settings.autoFallback, false);
    assert.equal(settings.fallbacks[0].agent, 'agy');
    assert.equal(settings.fallbacks[0].account, 'agy-b');
    assert.deepEqual(settings.fallbacks[1], { agent: 'local', serverId: 'fixture-server', model: 'qwen4:test', effort: 'auto' });
    await page.reload();
    await open();
    const saved = dialog.locator('[data-review-fallbacks] fieldset').first();
    assert.equal(await saved.locator('[name=account]').isVisible(), false);
    assert.equal(await saved.locator('[name=account]').inputValue(), 'agy-b');
    await saved.locator('summary').click();
    await saved.locator('[name=account]').waitFor();
    assert.ok((await dialog.boundingBox()).width <= 390);
    assert.deepEqual(errors, []);
    console.log('PASS project review settings preserve ordered CLI accounts and local server models on mobile');
  } finally { await browser?.close(); await fixture.close(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
