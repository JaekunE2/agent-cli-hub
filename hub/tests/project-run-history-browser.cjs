'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-run-history-'));
  const store = require('../projects')(path.join(dir, 'projects.json'));
  const project = store.save({ name: 'History fixture', cwd: dir, goal: '', agent: 'codex', termIds: [],
    tasks: [{ id: 'card', title: 'Repeated title', detail: '', stage: 'doing', after: [], termId: '' }] });
  const terms = ['10', '11', '12'].map(id => ({ id, title: 'Repeated title', agent: id === '11' ? 'claude' : 'codex', cwd: dir,
    sessionId: 'run-' + id, exited: null, status: 'idle', startedAt: Date.now() - (12 - Number(id)) * 1000,
    account: { id: 'account-' + id, label: 'Account ' + id }, projectTask: { projectId: project.id, taskId: 'card' } }));
  const fixture = await require('./browser-fixture')(store, (url, req, res) => {
    let result;
    if (url.pathname === '/api/overview') result = { terms, consoles: [], live: [], consolesOff: true };
    if (url.pathname === '/api/projects' && req.method === 'GET') result = { projects: [{ ...store.list()[0],
      tasks: [{ ...store.list()[0].tasks[0], lastRun: { termId: '12', agent: 'codex', source: 'project' },
        lastOutput:'Previous finished work', reviewNote:'Check mobile header' }],
      attempts:['failed','done'].map((apiState,i)=>({taskId:'card',apiState,sessionId:'chat-prev',
        apiAttemptId:'id'+i,startedAt:1000+i,agent:'local',model:'test-model'})),
      sessionRuns: terms.map(term => ({ ...term, termId: term.id, taskId: 'card' })),
    }] };
    if (!result) return false;
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(result)); return true;
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto(fixture.url + '/#projects:' + project.id + ':board');
    await page.waitForFunction(() => state.projects.some(p => p.sessionRuns?.length === 3));
    await page.evaluate(() => { state.showProjectTerms = true; renderSide(); });
    assert.equal(await page.locator('#side [data-key="term:10"], #side [data-key="term:11"]').count(), 0);
    assert.equal(await page.locator('#side [data-key="term:12"]').count(), 1);
    await page.evaluate(() => { const p = state.projects[0]; openProjectTaskDrawer(p, p.tasks[0]); });
    const history = page.getByRole('dialog').locator('.pj-run-history');
    await history.locator('summary').first().focus(); await page.keyboard.press('Enter');
    assert.equal(await history.locator('ul li').count(), 3);
    assert.equal(await history.locator('ul li small').filter({hasText:'담당자 ·'}).count(),2);
    await history.getByText('작업 인수인계').click();
    await history.getByText('Previous finished work').waitFor();
    await history.getByText('Check mobile header').waitFor();
    await history.getByText('실행 시도 · 2회').click();
    assert.match(await history.locator('ol li').first().innerText(),/test-model.*응답 완료/);
    assert.match(await history.locator('ol li').last().innerText(),/test-model.*실패/);
    assert.doesNotMatch(await history.locator('ol').innerText(),/undefined/);
    await history.getByText('Account 10', { exact: false }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await history.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await history.locator('[data-run-term="10"]').click();
    await page.waitForFunction(() => state.sel.kind === 'term' && String(state.sel.id) === '10');
    assert.equal(await page.locator('#side [data-key="term:10"]').count(), 0);
    await page.locator('[data-back-card]').press('Enter');
    await history.locator('[data-run-term="10"]:focus').waitFor({timeout:6000});
    const names = await history.locator('button').evaluateAll(list=>list.map(el=>el.getAttribute('aria-label')));
    assert.equal(new Set(names).size,3);
    assert.match(names[0],/Codex.*12/i);
    await history.locator('li small').filter({hasText:'Account 11 → Account 12'}).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS current sidebar run, three preserved histories, keyboard, mobile, and old chat navigation');
  } finally { await browser.close(); await fixture.close(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
