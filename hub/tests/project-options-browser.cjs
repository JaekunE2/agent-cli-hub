'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-options-'));
  const store = require('../projects')(path.join(cwd, 'data.json'));
  const task = { title: '검색', id: 'one', detail: '검증', stage: 'planned', after: [], termId: '' };
  store.save({ name: '테스트', goal: '검색 기능', agent: 'codex', cwd, tasks: [task], termIds: [] });
  const fixture = await require('./browser-fixture')(store);
  let browser;
  try {
    browser = await chromium.launch({ args: ['--disable-gpu'] });
    const page = await browser.newPage({ viewport: { width: 390, height: 860 } });
    page.setDefaultTimeout(6000);
    page.on('pageerror', err => { throw err; });
    await page.goto(fixture.url + '/#projects');
    await page.getByRole('tab', { name: '칸반 보드' }).click();
    await page.locator('[data-task=one] .pj-title').click();
    await page.locator('[data-drw-edit]').click();
    const form = page.locator('.pj-dialog[open]');
    await form.locator('summary').filter({ hasText: '담당 파일' }).press('Enter');
    await form.locator('[name=writePaths]').fill('src/search.js\ntests/search.js');
    await form.locator('summary').filter({ hasText: '세부 검증' }).press('Enter');
    await form.locator('[name=checks]').fill('[src/search.js] 필터 초기화\n검색어를 지우면 전체 목록');
    const save = () => form.getByRole('button', { name: '저장', exact: true }).click();
    await form.locator('[name=readOnlyTask]').check();
    await save();
    await form.getByText('읽기 전용 작업은 담당 파일·폴더를 비워 주세요.').waitFor();
    await form.locator('[name=readOnlyTask]').uncheck();
    await save();
    await form.waitFor({ state: 'hidden' });
    const saved = store.list()[0].tasks[0];
    assert.equal(saved.checks.length, 2);
    assert.deepEqual(saved.writePaths, ['src/search.js', 'tests/search.js']);
    await require('./project-option-assertions.cjs')(page, form, save, store, assert);
    console.log('PASS manual ownership, planner limits, native checks and validation');
  } finally {
    await browser?.close();
    await fixture.close();
    fs.rmSync(cwd, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
