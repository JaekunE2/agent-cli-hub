'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-targets-'));
  const store = require('../projects')(path.join(cwd, 'p.json'));
  const p = store.save({ name: '실행 설정', agent: 'codex', goal: '기능 개선', cwd, tasks: [], termIds: [] });
  let input;
  const fixture = await require('./browser-fixture')(store, async (url, req, res) => {
    const send = obj => { res.end(JSON.stringify(obj)); return true; };
    if (url.pathname === '/api/overview') return send({ terms: [], features: { projectApiTasks: true, projectExecutionV3: true } });
    if (url.pathname === '/api/local-llm/servers') return send(url.searchParams.has('model')
      ? { efforts: ['auto', 'high'] } : { servers: [{ id: 'fixture', models: ['demo'] }] });
    if (url.pathname === '/api/projects/plan/status') return send({ executionTargets: true, reviewChanges: true });
    if (url.pathname !== '/api/projects/plan') return false;
    let body = '';
    for await (const item of req) body += item;
    input = JSON.parse(body);
    return send({ tasks: [{ id: 'a', title: '검색', detail: '구현', after: [], stage: 'planned', termId: '' }] });
  });
  let browser;
  try {
    browser = await chromium.launch({ args: ['--disable-gpu'] });
    const page = await browser.newPage({ viewport: { width: 360, height: 840 } });
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(fixture.url + '/#projects:' + p.id + ':board');
    await page.waitForFunction(() => state.projects?.length && state.features?.projectExecutionV3);
    await page.evaluate(() => projectForm(state.projects[0]));
    await require('./project-target-assertions.cjs')(page, store, () => input);
    await require('./project-dependency-assertions.cjs')(page);
    assert.deepEqual(errors, []);
    console.log('PASS planner, card, merge settings and early check visibility');
  } finally {
    await browser?.close();
    await fixture.close();
    fs.rmSync(cwd, { recursive: true, force: true });
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
