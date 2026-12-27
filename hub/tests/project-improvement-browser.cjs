'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const improve = require('../project-improvement');

(async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-improvement-browser-'));
  const file = path.join(cwd, 'projects.json');
  const store = require('../projects')(file);
  let runs = 0;
  let pending = [];
  let reviewChanges = false;
  let planRequests = 0;
  let lastPlanDraft;
  let finishTurn, subChatActive;
  let browser, fixture;
  try {
    const initial = store.save({ name: 'Improvement demo', cwd, goal: 'Useful changes', agent: 'codex', termIds: [], autopilot: true,
      tasks: [{ id: 'existing', stage: 'doing', title: 'Existing work', detail: '', termId: '', after: [] }] });
    store.saveSubChat(initial.id, 'existing', { id: 'old-chat', title: 'Previous sub chat', agent: 'codex',
      messages: Array.from({ length: 24 }, (_, idx) => ({ role: 'assistant', text: `Previous reply ${idx}` })) });
    fixture = await require('./browser-fixture')(store, async (url, req, res) => {
      const json = (status, result) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(result));
        return true;
      };
      if (url.pathname === '/api/projects/task-result') return json(200, {
        stage: 'doing', termId: '2', startedAt: 1, responseReceived: true, output: 'UI changed',
        verification: { status: 'pass', older: true }, source: 'snapshot',
        files: [{ path: 'button.css', status: 'M' }], total: 1, snapshotId: 'fixture-snapshot',
      });
      if (url.pathname === '/api/projects/plan/status') return json(200, { reviewChanges, newVersionPlan: reviewChanges, sourceVersionPlan: reviewChanges });
      if (url.pathname === '/api/projects/task-chat-status') return json(200, { states: [
        { taskId: 'existing', chatId: 'old-chat', state: 'failed' },
        { taskId: 'existing', chatId: 'another-chat', state: 'reply', ts: '2026-12-10T01:00:00Z' },
      ] });
      if (url.pathname === '/api/projects/plan') {
        planRequests++;
        let body = '';
        for await (const chunk of req) body += chunk;
        const draft = JSON.parse(body);
        lastPlanDraft = draft;
        const project = store.list()[0];
        if (!draft.reviewChanges || draft.projectId !== project.id) {
          return json(400, { error: 'Expected reviewable project changes' });
        }
        const task = { stage: 'planned', detail: 'After instructions', termId: '', after: [] };
        if (draft.newVersionPlan) {
          if (draft.projectVersion) return json(400, { error: 'Expected a new version scope' });
          return json(200, { tasks: [{ ...task, id: 'new-version-card', title: 'New feature card' }] });
        }
        if (draft.goal === 'Version-only update') {
          if (draft.projectVersion !== '1.2.0') return json(400, { error: 'Expected version 1.2.0' });
          return json(200, { tasks: [{ ...task, id: 'version-add', title: 'Version card' }] });
        }
        if (draft.projectVersion) return json(400, { error: 'Expected changes to the base tasks' });
        const current = project.tasks.find(task => task.id === 'revise');
        return json(200, { tasks: [
          { ...task, id: 'draft-edit', title: 'Updated card', planTarget: { id: current.id, title: current.title, detail: current.detail } },
          { ...task, id: 'draft-middle', title: 'Setup card', after: ['draft-edit'] },
          { ...task, id: 'draft-add', title: 'Dependent card', after: ['draft-middle'] },
          { ...task, id: 'draft-skip', title: 'Optional card' },
        ] });
      }
      if (url.pathname === '/api/projects/task-chat') {
        if (req.method === 'GET') {
          const projectId = url.searchParams.get('projectId');
          const taskId = url.searchParams.get('taskId');
          return json(200, { chats: store.listSubChats(projectId, taskId), active: subChatActive,
            messageActions: true, requestReceipts: true, confirmTurns: true });
        }
        let raw = '';
        for await (const chunk of req) raw += chunk;
        const { projectId, taskId, chatId, prompt, agent, branchFrom, title, retryTs, requestId, confirmTurn } = JSON.parse(raw);
        const current = store.listSubChats(projectId, taskId).find(chat => chat.id === chatId);
        if (confirmTurn) {
          current.messages.find(message => message.turn?.id === confirmTurn).turn.state = 'checked';
          const chat = store.saveSubChat(projectId, taskId, current);
          return json(200, { chat, chats: store.listSubChats(projectId, taskId) });
        }
        if (req.method === 'PATCH') {
          const chat = store.saveSubChat(projectId, taskId, { ...current, title });
          return json(200, { chat, chats: store.listSubChats(projectId, taskId) });
        }
        if (branchFrom) {
          const chat = store.saveSubChat(projectId, taskId, { ...current, id: branchFrom.edit ? 'edited-chat' : 'branched-chat',
            title: branchFrom.edit ? 'Edited instruction' : 'Branched answer', sessionId: '',
            messages: current.messages.slice(0, branchFrom.index + (branchFrom.edit ? 0 : 1)) });
          return json(200, { chat, chats: store.listSubChats(projectId, taskId) });
        }
        if (chatId === 'new-chat') {
          if (prompt === 'Accepted before connection loss') {
            current.messages.push({ role: 'user', text: prompt, turn: { id: requestId, state: 'unconfirmed' } });
            store.saveSubChat(projectId, taskId, current);
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end('{');
            return true;
          }
          const failure = prompt === 'Force failure' && !retryTs;
          current.messages.push({ role: 'user', text: prompt }, failure ? { role: 'assistant', text: 'CLI failure', error: 'CLI failure' }
            : { role: 'assistant', text: retryTs ? 'Retried successfully' : 'Quoted reply' });
          const chat = store.saveSubChat(projectId, taskId, current);
          return json(failure ? 502 : 200, { ...(failure ? { error: 'CLI failure' } : {}), chat, chats: store.listSubChats(projectId, taskId) });
        }
        if (chatId || prompt !== 'New sub chat request') return json(400, { error: 'Expected a new chat' });
        const chat = { id: 'new-chat', title: prompt, agent, messages: [{ role: 'user', text: prompt }] };
        await new Promise(resolve => { finishTurn = resolve; });
        chat.messages.push({ role: 'assistant', text: 'New sub chat reply' });
        const saved = store.saveSubChat(projectId, taskId, chat);
        subChatActive = null;
        return json(200, { chat: saved, chats: store.listSubChats(projectId, taskId) });
      }
      if (url.pathname !== '/api/projects/improvement' && url.pathname !== '/api/term/chat-queue') return false;
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const input = chunks.length ? JSON.parse(chunks.join('')) : {};
      if (url.pathname === '/api/term/chat-queue') {
        if (input.action === 'skip') pending = pending.filter(item => item.id !== input.id);
        return json(200, { ok: true, items: pending });
      }
      const { status, result } = await improve(store, input, async () => {
        runs++;
        if (runs === 1) return { state: 'waiting', error: '현재 세션의 작업이 끝난 뒤 다시 보내세요.' };
        pending.push({ id: 'followup', text: input.prompt, state: 'queued', projectFollowup: true });
        return { state: 'queued', termId: '2', queueId: 'followup' };
      });
      return json(status, result);
    });
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(fixture.url + '/#projects');
    await page.getByRole('tab', { name: '칸반 보드' }).click();
    const composer = page.locator('.pj [data-project-improvement]').first();
    const openQuickPlan = (versionMode = false) => page.evaluate(newVersion => {
      projectFollowupForm(state.projects.find(project => project.id === state.sel.id), newVersion, state.sel.version || '', { prompt: '', quick: true });
    }, versionMode);
    await openQuickPlan();
    const quickPlan = page.getByRole('dialog', { name: '프로젝트 개선 시작', exact: true });
    assert.equal(await quickPlan.getByLabel('무엇을 바꾸고 싶나요?').evaluate(el => el === document.activeElement), true);
    assert.equal(await quickPlan.getByRole('combobox').count(), 0);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Project 메뉴', exact: true }).click();
    await page.getByRole('menuitem', { name: '직접 작업 요청', exact: true }).click();
    await composer.getByRole('textbox').fill('모바일 버튼을 고쳐주세요');
    await page.click('[data-main-mode]');
    assert.equal(await page.inputValue('#projectLeaderInput'),'모바일 버튼을 고쳐주세요');
    assert.equal(await page.locator('.pj textarea[name=prompt]:visible').count(),1);
    await page.click('[data-leader-direct]');
    assert.equal(await composer.getByRole('textbox').inputValue(),'모바일 버튼을 고쳐주세요');
    await page.reload();
    await page.getByRole('tab', { name: '칸반 보드' }).click();
    assert.equal(await composer.getByRole('textbox').inputValue(), '모바일 버튼을 고쳐주세요');
    await composer.getByRole('button', { name: '등록만' }).click();
    await composer.getByRole('status').filter({ hasText: '자동 진행에서 제외' }).waitFor();
    assert.equal(runs, 0);
    assert.equal(store.list()[0].tasks[1].autoExclude, true);
    const emptyCard = store.list()[0].tasks[1];
    await page.locator(`[data-task="${emptyCard.id}"]`).click();
    const chatPanel = page.locator('.pj-subchat-section');
    const emptyInput = chatPanel.getByRole('textbox', { name: '서브 개발 메시지' });
    assert.equal(await chatPanel.locator('#subChatHead').isVisible(), false);
    assert.equal(await chatPanel.locator('#subChatMsgs').isVisible(), false);
    const inputHeight = (await emptyInput.boundingBox()).height;
    assert.ok(inputHeight >= 44);
    assert.ok((await chatPanel.boundingBox()).height < 150);
    assert.equal(await chatPanel.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    if (process.env.HUB_PROJECT_QA_IMAGE) {
      await page.setViewportSize({ width: 1000, height: 860 });
      await chatPanel.screenshot({ path: process.env.HUB_PROJECT_QA_IMAGE });
      await page.setViewportSize({ width: 390, height: 844 });
    }
    await emptyInput.fill('First line\nSecond line\nThird line');
    assert.ok((await emptyInput.boundingBox()).height > inputHeight);
    await emptyInput.evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true })));
    assert.equal(await emptyInput.inputValue(), 'First line\nSecond line\nThird line');
    await page.keyboard.press('Escape');
    await composer.getByRole('combobox', { name: '대상 작업' }).selectOption('existing');
    await composer.getByRole('textbox').fill('방금 작업 이어서 수정');
    await composer.getByRole('button', { name: '이어서 실행' }).click();
    await composer.getByRole('status').filter({ hasText: '작업이 끝난 뒤' }).waitFor();
    assert.equal(await composer.getByRole('textbox').inputValue(), '방금 작업 이어서 수정');
    assert.equal(runs, 1);
    await composer.getByRole('button', { name: '이어서 실행' }).click();
    await composer.getByRole('status').filter({ hasText: '추가 지시를 대기열에 넣었습니다' }).waitFor();
    const chatStates = page.locator('[data-task="existing"] [data-subchat-status]');
    await chatStates.filter({ hasText: '새 응답' }).waitFor();
    await chatStates.filter({ hasText: '실패' }).click();
    const drawer = page.getByRole('dialog', { name: 'Existing work' });
    await drawer.getByText('추가 지시 1건').waitFor();
    await drawer.getByText(/이전 실행 검증 통과/).waitFor();
    await drawer.getByText('최근 응답 보기', { exact: true }).click();
    await drawer.getByText('UI changed').waitFor();
    await drawer.getByRole('button', { name: '변경 파일 보기' }).click();
    await drawer.getByText(/시작·완료 스냅샷 비교 · 1개/).waitFor();
    await drawer.getByRole('button', { name: 'button.css' }).waitFor();
    await drawer.getByRole('button', { name: '대기 취소' }).click();
    await drawer.getByText('추가 지시 1건').waitFor({ state: 'detached' });
    assert.equal(pending.length, 0);
    const messages = drawer.locator('#subChatMsgs');
    const newChat = drawer.getByRole('button', { name: '새 채팅', exact: true });
    const previousChat = drawer.getByRole('button', { name: /Previous sub chat/ });
    const subInput = drawer.locator('#subChatIn');
    await newChat.click();
    assert.equal(await messages.getByText('Previous reply 23').count(), 0);
    await subInput.fill('New sub chat request');
    await subInput.press('Enter');
    await messages.getByText('New sub chat request', { exact: true }).waitFor();
    await page.waitForResponse(res => res.url().includes('/api/projects/task-chat?'));
    assert.equal(await messages.getByText('New sub chat request', { exact: true }).count(), 1);
    assert.equal(typeof finishTurn, 'function');
    assert.equal(await subInput.isEnabled(), true);
    assert.equal(await drawer.locator('#subChatSend').isDisabled(), true);
    await subInput.fill('Next draft');
    subChatActive = { chatId: 'new-chat', agent: 'codex', stage: 'Still working', elapsedMs: 1200, reply: 'Partial answer' };
    await messages.getByText('Partial answer', { exact: true }).waitFor();
    await previousChat.click();
    assert.equal(await subInput.inputValue(), '');
    await subInput.fill('Other draft');
    await messages.getByText('Previous reply 0', { exact: true }).waitFor({ state: 'attached' });
    await messages.evaluate(el => { el.scrollTop = 0; });
    await page.waitForResponse(res => res.url().includes('/api/projects/task-chat?'));
    assert.equal(await messages.evaluate(el => el.scrollTop), 0);
    assert.equal(await messages.getByText('Still working', { exact: false }).count(), 0);
    finishTurn();
    const startedChat = drawer.getByRole('button', { name: /#2 New sub chat request/ });
    await startedChat.waitFor();
    assert.equal(await previousChat.getAttribute('aria-pressed'), 'true');
    assert.equal(await subInput.inputValue(), 'Other draft');
    await startedChat.click();
    await messages.getByText('New sub chat reply').waitFor();
    assert.equal(await subInput.inputValue(), 'Next draft');
    await newChat.click();
    assert.equal(await subInput.inputValue(), '');
    await startedChat.click();
    assert.equal(await subInput.inputValue(), 'Next draft');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: fixture.url });
    await messages.getByRole('button', { name: '메시지 복사 #2' }).click();
    await page.waitForFunction(async () => await navigator.clipboard.readText() === 'New sub chat reply');
    await subInput.fill('Expand that reply');
    await messages.getByRole('button', { name: '이 메시지 참조 #2' }).click();
    const quoted = '> [참조 #2]\n> New sub chat reply\n\nExpand that reply';
    assert.equal(await subInput.inputValue(), quoted);
    assert.equal(store.listSubChats(initial.id, 'existing').find(chat => chat.id === 'new-chat').messages.length, 2);
    const sent = page.waitForRequest(req => req.url().endsWith('/api/projects/task-chat') && req.method() === 'POST');
    await subInput.press('Enter');
    assert.equal((await sent).postDataJSON().prompt, quoted);
    await messages.getByText('Quoted reply', { exact: true }).waitFor();
    await subInput.fill('Force failure');
    await subInput.press('Enter');
    await messages.getByText('CLI failure', { exact: true }).waitFor();
    await subInput.fill('Keep this draft');
    await messages.getByRole('button', { name: '다시 시도' }).click();
    await messages.getByText('Retried successfully').waitFor();
    assert.equal(await subInput.inputValue(), 'Keep this draft');
    await subInput.fill('Accepted before connection loss');
    await subInput.press('Enter');
    await messages.getByText('응답 확인 불가 · CLI 실행 여부를 확인할 수 없습니다.').waitFor();
    assert.equal(await messages.getByText('Accepted before connection loss', { exact: true }).count(), 1);
    await messages.getByRole('button', { name: '실행 종료 확인' }).click();
    await page.getByRole('dialog', { name: '이전 실행 종료 확인' }).getByRole('button', { name: '종료 확인', exact: true }).click();
    await messages.getByText('응답 확인 불가 · CLI 실행 여부를 확인할 수 없습니다.').waitFor({ state: 'hidden' });
    const resendIds = [];
    await page.route('**/api/projects/task-chat', async route => {
      const req = route.request();
      if (req.method() !== 'POST' || req.postDataJSON()?.prompt !== 'First attempt not received') return route.continue();
      resendIds.push(req.postDataJSON().requestId);
      if (resendIds.length === 1) await route.abort();
      else await route.continue();
    });
    await subInput.fill('First attempt not received');
    await subInput.press('Enter');
    const resendButton = drawer.getByRole('button', { name: '같은 요청 다시 보내기' });
    await resendButton.waitFor();
    assert.equal(resendIds.length, 1);
    await resendButton.click();
    await messages.getByText('First attempt not received', { exact: true }).waitFor();
    assert.equal(resendIds.length, 2);
    assert.equal(resendIds[0], resendIds[1]);
    await messages.getByRole('button', { name: '이 메시지에서 분기 #2' }).click();
    await drawer.getByRole('button', { name: /Branched answer/ }).waitFor();
    assert.equal(await messages.getByText('Quoted reply', { exact: true }).count(), 0);
    await messages.getByRole('button', { name: '수정 후 재실행 #1' }).click();
    await drawer.getByRole('button', { name: /Edited instruction/ }).waitFor();
    assert.equal(await subInput.inputValue(), 'New sub chat request');
    await drawer.getByRole('button', { name: '채팅 이름 변경' }).click();
    const rename = page.getByRole('dialog', { name: '채팅 이름 변경' });
    await rename.getByRole('textbox', { name: '채팅 이름' }).fill('Custom branch');
    await rename.getByRole('button', { name: '저장' }).click();
    await rename.waitFor({ state: 'detached' });
    const search = drawer.getByRole('searchbox', { name: '서브 개발 채팅 검색' });
    await search.fill('Quoted reply');
    await startedChat.waitFor();
    assert.equal(await drawer.getByRole('button', { name: /Custom branch/ }).count(), 0);
    await search.fill('');
    await subInput.fill('Unsaved branch draft');
    await page.keyboard.press('Escape');
    await page.locator('[data-task="existing"]').click();
    assert.equal(await drawer.getByRole('button', { name: /Custom branch/ }).getAttribute('aria-pressed'), 'true');
    assert.equal(await subInput.inputValue(), 'Unsaved branch draft');
    let project = store.list()[0];
    const baseline = { id: 'revise', title: 'Original card', detail: 'Before instructions', stage: 'planned',
      termId: '', after: ['existing'], agent: 'agy', autoExclude: true };
    store.save({ ...project, versions: [{ number: '1.2.0', goal: 'New version' }], tasks: [...project.tasks, baseline] });
    await page.reload();
    await page.getByRole('tab', { name: '칸반 보드' }).click();
    if (!await composer.evaluate(el => el.open)) await composer.locator('summary').click();
    await composer.getByRole('combobox', { name: '대상 작업' }).selectOption('');
    await composer.getByRole('textbox').fill('Split this improvement');
    await composer.getByRole('button', { name: '여러 카드로 나누기' }).click();
    const plan = page.getByRole('dialog', { name: '개선 요청 나누기' });
    assert.equal(await plan.getByRole('textbox').inputValue(), 'Split this improvement');
    const generate = plan.getByRole('button', { name: '카드 초안 만들기' });
    const apply = plan.getByRole('button', { name: '선택한 변경 적용' });
    const edit = plan.getByRole('checkbox', { name: /Updated card/ });
    const setup = plan.getByRole('checkbox', { name: /Setup card/ });
    const optional = plan.getByRole('checkbox', { name: /Optional card/ });
    const selection = plan.locator('[data-plan-selection]');
    const prerequisites = plan.getByRole('button', { name: '필요한 선행 카드 함께 선택' });
    await generate.click();
    await plan.getByRole('alert').filter({ hasText: '최신 Hub 서버' }).waitFor();
    reviewChanges = true;
    await generate.click();
    await edit.waitFor();
    assert.equal(await edit.isChecked(), false);
    await setup.uncheck();
    await selection.filter({ hasText: '필요한 선행 카드 · Updated card, Setup card' }).waitFor();
    await plan.getByText('수정 전 내용 보기').click();
    await plan.getByText('Before instructions').waitFor();
    await apply.click();
    await selection.and(page.locator(':focus')).waitFor();
    assert.equal(store.list()[0].tasks.some(task => task.id === 'draft-add'), false);
    await prerequisites.focus();
    await page.keyboard.press('Enter');
    await selection.filter({ hasText: '선택 · 새 카드 3개 · 수정 1개' }).waitFor();
    assert.equal(await edit.isChecked(), true);
    assert.equal(await setup.isChecked(), true);
    assert.equal(await prerequisites.isVisible(), false);
    assert.equal(store.list()[0].tasks.some(task => task.id === 'draft-add'), false);
    await optional.uncheck();
    const beforeReload = planRequests;
    await plan.getByRole('button', { name: '닫기', exact: true }).click();
    await page.reload();
    await composer.getByRole('button', { name: '여러 카드로 나누기' }).click();
    await edit.waitFor();
    assert.equal(await edit.isChecked(), true);
    assert.equal(await optional.isChecked(), false);
    assert.equal(planRequests, beforeReload);
    project = store.list()[0];
    store.save({ ...project, tasks: project.tasks.map(task => task.id === 'revise' ? { ...task, detail: 'Newer instructions' } : task) });
    await apply.click();
    await plan.getByRole('alert').filter({ hasText: '수정할 카드가 변경' }).waitFor();
    await generate.click();
    await edit.check();
    await optional.uncheck();
    await apply.click();
    await plan.waitFor({ state: 'detached' });
    const saved = store.list()[0];
    const revised = saved.tasks.find(task => task.id === 'revise');
    assert.deepEqual([revised.title, revised.detail, revised.agent, revised.autoExclude, revised.after],
      ['Updated card', 'After instructions', 'agy', true, ['existing']]);
    const added = saved.tasks.find(task => task.id === 'draft-add');
    assert.deepEqual([added.after, added.stage, added.autoExclude], [['draft-middle'], 'planned', true]);
    assert.deepEqual(saved.tasks.find(task => task.id === 'draft-middle').after, ['revise']);
    assert.equal(saved.tasks.some(task => task.id === 'draft-skip'), false);
    await page.locator('[data-plan-applied-task="draft-add"]').waitFor();
    assert.equal(await page.locator('[data-plan-applied-task="draft-skip"]').count(), 0);
    const reopened = page.locator('.pj [data-project-improvement]').first();
    if (!await reopened.evaluate(el => el.open)) await reopened.locator('summary').click();
    assert.equal(await reopened.getByRole('textbox').inputValue(), '');
    await page.locator('#projectVersionPick').selectOption('1.2.0');
    await page.waitForURL(/:board:1\.2\.0$/);
    await composer.locator('summary').click();
    await composer.getByRole('textbox').fill('Version-only update');
    await composer.getByRole('button', { name: '여러 카드로 나누기' }).click();
    await generate.click();
    await plan.getByRole('checkbox', { name: /Version card/ }).waitFor();
    await apply.click();
    await plan.waitFor({ state: 'detached' });
    assert.equal(store.list()[0].tasks.find(task => task.id === 'version-add').version, '1.2.0');
    assert.equal(await page.locator('#projectVersionPick').inputValue(), '1.2.0');
    await page.getByRole('tab', { name: '버전 이력' }).click();
    await page.locator('#projectSaveSnapshot').click();
    const versionSave = page.getByRole('dialog', { name: '버전 저장', exact: true });
    await versionSave.locator('[data-version-result="version-add"] summary').click();
    await versionSave.getByText('카드 실행의 변경 파일 1개', { exact: true }).waitFor();
    await versionSave.getByText('이전 실행 검증 · 통과', { exact: true }).waitFor();
    await versionSave.getByRole('button', { name: '닫기', exact: true }).click();
    if (!await composer.evaluate(el => el.open)) await composer.locator('summary').click();
    await composer.getByRole('textbox').fill('New feature in another version');
    await composer.getByRole('button', { name: '여러 카드로 나누기' }).click();
    await plan.getByRole('combobox', { name: '작업 구분' }).selectOption('version');
    assert.equal(await plan.getByRole('combobox', { name: '기준 버전' }).inputValue(), '1.2.0');
    await plan.getByRole('combobox', { name: '기준 버전' }).selectOption('');
    assert.equal(await plan.getByRole('textbox', { name: '버전 번호' }).inputValue(), '1.2.1');
    await generate.click();
    await plan.getByRole('checkbox', { name: /New feature card/ }).waitFor();
    await apply.click();
    await plan.waitFor({ state: 'detached' });
    assert.equal(store.list()[0].tasks.find(task => task.id === 'new-version-card').version, '1.2.1');
    assert.ok(store.list()[0].versions.some(version => version.number === '1.2.1'));
    const latest = store.list()[0];
    store.save({ ...latest, versions: latest.versions.map(version => version.number === '1.2.0'
      ? { ...version, completedCommit: 'a'.repeat(40) } : version) });
    await page.reload();
    await page.locator('#projectVersionPick').selectOption('1.2.0');
    await openQuickPlan(true);
    const confirmedPlan = page.getByRole('dialog', { name: '프로젝트 개선 시작', exact: true });
    const scope = confirmedPlan.locator('[data-improvement-settings] summary');
    assert.match(await scope.textContent(), /v1\.2\.0 → v1\.2\.2/);
    assert.equal(await confirmedPlan.getByRole('combobox').count(), 0);
    await scope.click();
    assert.equal(await confirmedPlan.getByLabel('작업 구분').inputValue(), 'version');
    assert.equal(await confirmedPlan.getByLabel('기준 버전').inputValue(), '1.2.0');
    assert.equal(await confirmedPlan.getByLabel('버전 번호').inputValue(), '1.2.2');
    await scope.click();
    const goal = confirmedPlan.getByLabel('무엇을 바꾸고 싶나요?');
    await goal.fill('Improve the confirmed version');
    const countBefore = planRequests;
    await goal.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
    assert.equal(planRequests, countBefore);
    await goal.press('Enter');
    await confirmedPlan.getByRole('checkbox', { name: /New feature card/ }).waitFor();
    assert.equal(lastPlanDraft.sourceVersion, '1.2.0');
    assert.equal(lastPlanDraft.newVersionPlan, true);
    const followup = confirmedPlan.getByLabel('초안에 추가할 요청');
    await followup.fill('Also verify mobile');
    await followup.press('Enter');
    await page.waitForFunction(() => document.querySelector('dialog [name=refine]')?.value === '');
    assert.equal(lastPlanDraft.goal, 'Improve the confirmed version\n\nAlso verify mobile');
    assert.equal(planRequests, countBefore + 2);
    assert.equal(await confirmedPlan.getByRole('button', { name: '선택한 작업 등록' }).isVisible(), true);
    assert.equal(store.list()[0].versions.some(version => version.number === '1.2.2'), false);
    await page.keyboard.press('Escape');
    await confirmedPlan.waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
    console.log('PASS: mobile project composer, sub-chat polling and scroll, draft restoration, selective application and version scope');
  } finally {
    finishTurn?.();
    await browser?.close();
    await fixture?.close();
    fs.rmSync(file, { force: true });
    fs.rmdirSync(cwd);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
