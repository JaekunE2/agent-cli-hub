'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

async function run(browser, language) {
  const task = (id, title, fields = {}) => ({ id, title, stage: 'planned', after: [], detail: '', termId: '', ...fields });
  const now = Date.now();
  const worker = task('worker', 'Filter feed', { stage: 'doing', termId: '9', writePaths: ['feed.js'],
    checks: ['[feed.js] Empty filters', '[feed.js] Sort order', 'Integration'],
    lastRun: { termId: '9', agent: 'codex', source: 'task', startedAt: now - 9000 },
    nativeActivity: { active: 2, observed: 3, done: 1, peak: 3 },
    scopeAlert: { file: 'src/server.js' },
    earlyReview: [{ startedAt: now - 1000, items: [{ id: 1 }] },
      { startedAt: now - 4000, finishedAt: now - 2000, ok: true, items: [{ id: 2 }] }] });
  const p = { id: 'demo', name: 'Feed', termIds: [], cwd: 'D:\\demo', agent: 'codex', goal: 'Filters',
    autopilot: true, nativeChecks: true, earlyChecks: true, maxConcurrent: 1, tasks: [
      worker, task('ask', 'Review query', { stage: 'doing', reviewStatus: 'awaiting-input',
        timeline: [{ at: now - 1000, phase: 'reply-queued' }] }),
      task('api', 'API'), task('spec', 'List contract', { parentId: 'api' }),
      task('app', 'Build view', { after: ['spec'] }),
    ] };
  const store = { list: () => [p], tokenSummary: () => ({}), allSubChats: () => ({}),
    hidden: () => new Set(), listSubChats: () => [], vaultRuns: () => [] };
  const fixture = await require('./browser-fixture')(store, (url, req, res) => {
    if (url.pathname !== '/api/overview') return false;
    res.end(JSON.stringify({ terms: [{ id: '9', agent: 'codex', status: 'busy', exited: null,
      title: 'Feed', cwd: p.cwd, startedAt: now - 10000, projectTask: { projectId: p.id, taskId: 'worker' } }],
      features: { projectExecutionV3: true, projectApiTasks: true } }));
    return true;
  }, { language });
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  page.setDefaultTimeout(6800);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(fixture.url + '/#projects:demo:board');
    await require('./project-status-assertions.cjs')(page, language, path);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    await fixture.close();
  }
}
(async () => {
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  try {
    for (const lang of ['ko', 'en']) await run(browser, lang);
    console.log('PASS live status and prerequisite links ko/en');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
