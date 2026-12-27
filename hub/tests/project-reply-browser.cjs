'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const { createSessionRoutes } = require('../routes-sessions');
const { createStructuredChat } = require('../structured-chat');
const { createHubEvents } = require('../hub-events');
const { runScheduledChat } = require('../schedule-chat-runner');

(async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-card-reply-'));
  const working = path.join(cwd, 'work');
  fs.mkdirSync(working);
  const git = (...args) => execFileSync('git', args, { cwd: working, encoding: 'utf8' }).trimEnd();
  git('init', '-q');
  git('config', 'user.email', 'fixture@localhost');
  git('config', 'user.name', 'Fixture');
  git('config', 'core.autocrlf', 'false');
  const write = text => {
    fs.writeFileSync(path.join(working, 'shared.txt'), text + '\n');
    git('add', 'shared.txt');
    git('commit', '-qm', text);
  };
  write('original');
  const events = createHubEvents();
  const store = require('../projects')(path.join(cwd, 'projects.json'));
  const hub = { baseDir: cwd, projects: store, terms: new Map(), publishEvent: events.publish };
  hub.gitCheckpoints = require('../git-checkpoints').createGitCheckpoints({ dataDir: path.join(cwd, 'data') });
  let finishFirstReply;
  const firstReply = new Promise(resolve => { finishFirstReply = resolve; });
  hub.structuredChat = createStructuredChat(hub, {
    accounts: () => [{ id: 'fixture' }],
    async run(chat, text, actions) {
      if (text === 'First follow-up') await firstReply;
      if (text === 'Fail this follow-up') throw new Error('Fixture provider failed');
      if (/^(First|Second) follow-up$/.test(text)) {
        assert.equal(chat.cwd, fs.realpathSync(working));
        write(text);
      }
      actions.finishText('Reply to ' + text);
    },
  });
  const p = store.save({ name: 'Card replies', cwd, goal: 'Verify card replies', agent: 'codex', termIds: [], tasks: ['a', 'b'].map(id => ({
    id, title: 'Card ' + id, detail: '', stage: 'doing', after: [], termId: '',
  })) });
  const chatIds = new Map();
  const legacyId = '0'.repeat(32);
  for (const task of p.tasks) {
    const chat = hub.structuredChat.create({ cwd: task.id === 'a' ? working : cwd, agent: 'local', account: 'fixture' },
      { messages: [{ role: 'user', text: 'Legacy request', ...(task.id === 'a' && { origin: `card-reply:${p.id}:a:${legacyId}` }) },
        { role: 'assistant', text: 'Recent answer ' + task.id }] });
    store.save(store.list()[0], { taskRun: { taskId: task.id, run: { agent: 'local', source: 'task', apiChatId: chat.id } } });
    chatIds.set(task.id, chat.id);
  }
  const { handleSessionRoutes } = createSessionRoutes(hub);
  const streams = new Set();
  const fixture = await require('./browser-fixture')(store, (url, req, res) => {
    if (url.pathname === '/api/projects/candidates') {
      res.setHeader('content-type', 'application/json');
      if (url.searchParams.has('candidate')) res.end(JSON.stringify({ diff: '+verified change' }));
      else res.end(JSON.stringify({ options: [], run: { id: 'compare', state: 'done', path: 'save.test.js', candidates: [
        { id: 'pass', label: 'Codex candidate', state: 'done', check: 'pass', commit: 'abc', fileCount: 1 },
        { id: 'fail', label: 'Claude candidate', state: 'done', check: 'fail', commit: 'def', fileCount: 1 },
      ] } }));
      return true;
    }
    if (url.pathname === '/api/events') {
      streams.add(res);
      res.once('close', () => streams.delete(res));
      events.connect(req, res);
      return true;
    }
    if (url.pathname !== '/api/projects/task-reply') return false;
    return handleSessionRoutes(url.pathname, url, req, res, async () => {
      let text = '';
      for await (const chunk of req) text += chunk;
      return JSON.parse(text);
    }, (response, status, payload) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(payload));
    }, () => true);
  });
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    const terminalCalls = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => { if (new URL(req.url()).pathname === '/api/term/new') terminalCalls.push(req.url()); });
    const open = id => page.locator(`[data-task="${id}"] .pj-title`).click();
    const drawer = page.getByRole('dialog');
    const input = drawer.getByRole('textbox', { name: '작업 답장' });
    const status = drawer.locator('[data-card-reply-status]');
    await page.goto(`${fixture.url}/?t=fixture#projects:${p.id}:board`);
    await open('a');
    await page.locator('[data-result-candidates]').click();
    const comparison = page.getByRole('dialog', { name: '작업 후보 비교' });
    await comparison.getByText('테스트 통과 · 변경 1개', { exact: true }).waitFor();
    assert.equal(await comparison.getByRole('button', { name: '이 후보 적용' }).count(), 1);
    await comparison.getByRole('button', { name: '변경 보기' }).first().click();
    await comparison.getByText('+verified change', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    const viewQuery = new URLSearchParams({ projectId: p.id, taskId: 'a' });
    const initial = await page.request.get(fixture.url + '/api/projects/task-reply?' + viewQuery);
    assert.equal((await initial.json()).answers?.at(-1)?.text, 'Recent answer a');
    await drawer.getByText('Recent answer a', { exact: true }).waitFor();
    await drawer.getByText('수정 전후 비교', { exact: true }).click();
    await drawer.getByText('이 요청은 수정 전후를 비교할 수 없습니다.', { exact: true }).waitFor();
    const legacyQuery = new URLSearchParams({ projectId: p.id, taskId: 'a', requestId: legacyId, termId: '', sessionId: chatIds.get('a') });
    assert.deepEqual(await (await page.request.get(fixture.url + '/api/projects/task-reply?' + legacyQuery)).json(), { state: 'unavailable' });
    await input.fill('First follow-up');
    await drawer.getByRole('button', { name: '지금 전달', exact: true }).click();
    await status.filter({ hasText: 'Hub 접수' }).waitFor();
    await input.fill('Second follow-up');
    await drawer.getByRole('button', { name: '지금 전달', exact: true }).click();
    await status.filter({ hasText: '이미 작업 중입니다.' }).waitFor();
    assert.equal(await input.inputValue(), 'Second follow-up');
    await drawer.locator('[data-card-reply-form] [value=after].primary').waitFor();
    await input.press('Control+Enter');
    await status.filter({ hasText: '현재 작업 후 전달 대기' }).waitFor();
    const aChatId = chatIds.get('a');
    assert.ok((await drawer.locator('[data-card-recipient]').textContent()).includes(aChatId.slice(-8)));
    await input.fill('Remove me');
    await drawer.getByRole('button', { name: '현재 작업 후 전달', exact: true }).click();
    await drawer.locator('[data-card-queued] .row').filter({hasText:'Remove me'}).getByRole('button').click();
    await status.filter({hasText:'전달 취소'}).waitFor();
    const entries = hub.structuredChat.load(aChatId).queue;
    assert.deepEqual(entries.map(q => q.text), ['Second follow-up']);
    await input.fill('Keep this draft');
    await page.keyboard.press('Escape');
    await open('a');
    await input.waitFor();
    assert.equal(await input.inputValue(),'Keep this draft');
    await input.fill('');
    const [queued] = hub.structuredChat.load(aChatId).queue;
    hub.structuredChat.queue(aChatId, { action: 'queue-remove', queueId: queued.id });
    await status.filter({ hasText: 'Hub 접수' }).waitFor();
    await input.fill('Second follow-up');
    await drawer.getByRole('button', { name: '현재 작업 후 전달', exact: true }).click();
    await status.filter({ hasText: '현재 작업 후 전달 대기' }).waitFor();
    await page.keyboard.press('Escape');
    await open('b');
    await drawer.getByText('Recent answer b', { exact: true }).waitFor();
    const foreignUpdate = page.waitForEvent('request', {
      predicate: req => req.url().includes('task-reply?') && req.url().includes('taskId=b'),
    });
    events.publish('project-reply', { projectId: p.id, taskId: 'a', requestId: 'foreign', state: 'failed' });
    await foreignUpdate;
    assert.equal(await status.textContent(), '');
    finishFirstReply();
    await page.keyboard.press('Escape');
    await open('a');
    await drawer.getByText('Reply to Second follow-up', { exact: true }).waitFor();
    const expected = [['First', 'HEAD~2', 'HEAD~1'], ['Second', 'HEAD~1', 'HEAD']];
    for (const [label, before, after] of expected) {
      const answer = drawer.locator('.pj-card-reply-answer').filter({ hasText: 'Reply to ' + label + ' follow-up' });
      assert.equal(await answer.locator('small').textContent(), label+' follow-up');
      await answer.locator('summary').focus();
      await page.keyboard.press('Enter');
      await answer.locator('pre').waitFor();
      assert.deepEqual(await answer.locator('li').allTextContents(), git('diff', '--name-only', before, after).split('\n'));
      assert.equal((await answer.locator('pre').textContent()).trimEnd(), git('diff', before, after));
      await answer.getByLabel('검토할 변경 줄').selectOption({ label: `shared.txt:1 · +${label} follow-up` });
      await answer.getByRole('button', { name: '줄에 코멘트 달기' }).click();
      assert.match(await input.inputValue(), /shared\.txt:1\n\+.+ follow-up\n코멘트: /);
      await input.fill('');
    }
    const firstRequest = hub.structuredChat.load(aChatId).messages.find(m => m.text === 'First follow-up').origin.split(':').at(-1);
    const otherQuery = new URLSearchParams({ projectId: p.id, taskId: 'b', requestId: firstRequest, termId: '', sessionId: chatIds.get('b') });
    assert.equal((await page.request.get(fixture.url + '/api/projects/task-reply?' + otherQuery)).status(), 404);
    await page.reload();
    await open('a');
    await drawer.getByText('Reply to Second follow-up', { exact: true }).waitFor();
    await status.filter({ hasText: 'Hub 접수' }).waitFor();
    const restored = drawer.locator('.pj-card-reply-answer').filter({ hasText: 'Reply to First follow-up' });
    await restored.locator('summary').click();
    await restored.locator('pre').waitFor();
    assert.equal((await restored.locator('pre').textContent()).trimEnd(), git('diff', 'HEAD~2', 'HEAD~1'));
    await input.fill('No edits');
    await drawer.getByRole('button', { name: '지금 전달', exact: true }).click();
    const unchanged = drawer.locator('.pj-card-reply-answer').filter({ hasText: 'Reply to No edits' });
    await unchanged.locator('summary').click();
    await unchanged.getByText('변경된 파일이 없습니다.', { exact: true }).waitFor();
    await input.fill('Fail this follow-up');
    await drawer.getByRole('button', { name: '지금 전달', exact: true }).click();
    await status.filter({ hasText: 'Fixture provider failed' }).waitFor();
    await runScheduledChat(hub, { sessionId: chatIds.get('a') }, 'Scheduled follow-up', Date.now() + 5000, 10);
    await drawer.getByText('Reply to Scheduled follow-up', { exact: true }).waitFor();
    await page.reload();
    await open('a');
    await drawer.getByText('Reply to Scheduled follow-up', { exact: true }).waitFor();
    await status.filter({ hasText: 'Fixture provider failed' }).waitFor();
    await page.keyboard.press('Escape');
    await open('b');
    await drawer.getByText('Recent answer b', { exact: true }).waitFor();
    const heldChat = hub.structuredChat.load(chatIds.get('b'));
    const heldId = 'a'.repeat(32);
    hub.structuredChat.holdReply(heldChat, { origin: `card-reply:${p.id}:b:${heldId}`, text: 'Held until a slot is free', at: Date.now() });
    await status.filter({hasText:'빈자리 대기'}).waitFor();
    await drawer.locator('[data-cancel-reply]').click();
    await status.filter({hasText:'전달 취소'}).waitFor();
    assert.equal(hub.structuredChat.load(heldChat.id).pendingProjectReply, undefined);
    assert.equal(hub.structuredChat.load(heldChat.id).messages.length, heldChat.messages.length);
    await input.fill('Non-Git follow-up');
    await drawer.getByRole('button', { name: '지금 전달', exact: true }).click();
    const noGit = drawer.locator('.pj-card-reply-answer').filter({ hasText: 'Reply to Non-Git follow-up' });
    await noGit.locator('summary').click();
    await noGit.getByText('이 요청은 수정 전후를 비교할 수 없습니다.', { exact: true }).waitFor();
    assert.equal(await drawer.locator('[data-project-reply]').evaluate(el => el.scrollWidth > el.clientWidth), false);
    assert.deepEqual(terminalCalls, []);
    assert.deepEqual(errors, []);
    console.log('Card reply browser: two per-answer diffs match git diff, empty diff, legacy/non-Git unavailable, foreign request 404, queued/cancel/reload, mobile, pageerror 0');
  } finally {
    await browser?.close();
    for (const stream of streams) stream.end();
    await fixture.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
