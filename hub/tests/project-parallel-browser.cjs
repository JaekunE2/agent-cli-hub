'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'parallel-board-'));
  const store = require('../projects')(path.join(cwd, 'tasks.json'));
  const tasks = ['검색 결과 필터 구현', 'CSV 내보내기 검증', '검색 결과 테스트', '오류 메시지 개선']
    .map((title, i) => ({ id: 't' + i, title, detail: '', termId: '', after: i === 2 ? ['t0'] : [], stage: i < 2 ? 'doing' : 'planned' }));
  tasks[0].checks = ['전체 검색', '결과 없음', '필터 초기화', '검색어 <a> 표시'];
  const p = store.save({ cwd, goal: '', name: '검색 개선', agent: 'codex', autopilot: true, termIds: [], tasks });
  const startedAt = Date.now() - 65000;
  store.save(p, { taskRun: { taskId: 't1', run: { agent: 'claude-api', apiChatId: 'chat', source: 'task', startedAt } } });
  let chat = 'working';
  const terms = [{ id: '1', title: 'CLI', agent: 'codex', status: 'busy', cwd, startedAt, exited: null,
    projectTask: { projectId: p.id, taskId: 't0' } }];
  const fixture = await require('./browser-fixture')(store, (url, req, res) => {
    if (url.pathname !== '/api/overview') return false;
    res.end(JSON.stringify({ terms, structuredStates: { chat } }));
    return true;
  });
  let browser;
  try {
    browser = await chromium.launch({ args: ['--disable-gpu'] });
    const page = await browser.newPage();
    page.on('pageerror', e => { throw e; });
    await page.goto(fixture.url + '/#projects');
    await page.getByRole('tab', { name: '칸반 보드' }).click();
    const wait = text => page.getByText(text).first().waitFor({ timeout: 5000 });
    await wait('병렬 실행 2개');
    await page.locator('.pj-task .pj-checks summary').press('Enter');
    await wait('검색어 <a> 표시');
    assert.equal(await page.locator('.drw-backdrop').count(), 0);
    await wait('선행 대기 1개');
    await wait('동시 실행 한도 대기');
    assert.match(await page.locator('.pj-workers').innerText(), /Claude API/);
    for (const width of [1280, 560, 360]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.locator('.pj-activity').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    }
    chat = 'waiting';
    await page.evaluate(() => refreshOverview());
    await wait('실행 중 1개');
    if (!await page.locator('#projectLimit').isVisible()) await page.click('[data-pj-activity-toggle]');
    await page.selectOption('#projectLimit', '3');
    await wait('시작 대기');
    assert.equal(store.list()[0].maxConcurrent, 3);
    assert.equal(store.list()[0].agent, 'codex');
    if (!await page.locator('.pj-workers button').first().isVisible()) await page.click('[data-pj-activity-toggle]');
    await page.locator('.pj-workers button').press('Enter');
    await page.locator('.drw-backdrop').waitFor();
    console.log('PASS parallel board');
  } finally {
    await browser?.close();
    await fixture.close();
    fs.rmSync(cwd, { recursive: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
