'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-times-'));
  const store = require('../projects')(path.join(cwd, 'p.json'));
  const tasks = ['공통 응답 형식', '폴더 목록 API', '폴더 설정 화면', '예약 목록 필터', '빈 상태 안내', '회귀 검사', '검색 결과 정렬']
    .map((title, i) => ({ title, id: 't' + i, detail: '', after: i === 5 ? ['t1', 't2'] : [], termId: '',
      stage: ['done', 'doing', 'doing', 'review', 'merge', 'planned', 'doing'][i] }));
  Object.assign(tasks[1], { writePaths: ['src/routes.js'], reviewStatus: 'awaiting-input', reviewNote: '실행 승인을 기다리고 있습니다.' });
  Object.assign(tasks[2], { writePaths: ['src/ui.js'], checks: ['[src/ui.js] 빈 상태 문구가 있다', '목록을 열면 폴더가 보인다'] });
  tasks[3].reviewStatus = 'retry-queued';
  tasks[4].reviewStatus = 'merge-pending';
  const p = store.save({ name: '폴더 관리 · 검증 예시', goal: '', cwd: 'D:\\demo\\folder-manager', termIds: [], tasks, autopilot: true, maxConcurrent: 4 });
  const now = Date.now();
  store.save(p, { taskRun: { taskId: 't6', run: { agent: 'claude-api', apiChatId: 'api-6', source: 'task', startedAt: now - 24000 } } });
  const fixture = await require('./browser-fixture')(store, (url, req, res) => {
    if (url.pathname === '/api/recent') { res.end('{"sessions":[]}'); return true; }
    if (url.pathname !== '/api/overview') return false;
    const terms = [1, 2].map(i => ({ id: String(i), agent: i === 1 ? 'codex' : 'claude', title: 'CLI',
      status: i === 1 ? 'idle' : 'busy', exited: null, cwd: p.cwd, startedAt: now - 75000,
      projectTask: { projectId: p.id, taskId: 't' + i } }));
    res.end(JSON.stringify({ terms, structuredStates: { 'api-6': 'working' } }));
    return true;
  });
  let browser;
  try {
    browser = await chromium.launch({ args: ['--disable-gpu'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 945 } });
    page.on('pageerror', err => { throw err; });
    await page.goto(fixture.url + '/#projects');
    await page.getByRole('tab', { name: '칸반 보드' }).click();
    await require('./project-timeline-assertions.cjs')(page, assert);
    console.log('PASS timeline, waiting, scope and mobile');
  } finally {
    await browser?.close();
    await fixture.close();
    fs.rmSync(cwd, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
