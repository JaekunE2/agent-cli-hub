'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const { checkAutopilotCompletions } = require('../project-autopilot');
const { readLeaderPlan } = require('../project-plan');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-leader-browser-'));
  const cwd = path.join(dir, 'work');
  fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(cwd, 'README.md'), 'fixture');
  const projects = require('../projects')(path.join(dir, 'projects.json'));
  const cursor=process.argv.includes('--cursor');
  const p = projects.save({ name: 'Leader test', cwd, goal: 'Search', agent: cursor?'cursor':'codex', termIds: [],
    tasks: [{ id: 'manual', title: 'Manual card', detail: '', stage: 'planned', after: [], termId: '' }] });
  const recovery=process.argv.includes('--recovery');
  if(recovery){
    const a={...p.tasks[0],id:'a',title:'서버 전송',checks:['전송 확인','오류 확인']};
    const b={...a,id:'b',title:'휴대폰에서 점검',after:['a']};
    projects.save({...p,tasks:[...p.tasks,a,b]},{leaderTurn:{id:'c'.repeat(32),version:'',prompt:'복구',at:Date.now(),
      state:'delegated',reply:'등록',taskIds:['a','b'],dispatchError:'배정 실패 예시'}});
  }
  const multiple = process.argv.includes('--linked');
  const linked = multiple && projects.save({name:'Mobile',cwd,goal:'Mobile',agent:'claude',termIds:[],tasks:[]});
  if (multiple) projects.save({...p,linkedProjects:[linked.id],decisions:'Use the shared API'});
  const launches = [], authSelections = [];
  const transcript = [{ role: 'user', text: 'Check the search flow.' }, { role: 'assistant', text: 'I found the search bottleneck.' }];
  let inputs = [];
  const hub = { baseDir: dir, config: { versionStorageDir: path.join(dir, 'versions'), cursorAgent:cursor?process.execPath:path.join(dir,'missing.exe'),
    llm: { url: 'http://127.0.0.1:1', model: 'fixture-model' } }, projects, terms: new Map(),
    projectAccounts: { list: () => [{ id: 'agy-a', label: 'Test account' }], resolve: (agent, account) => { authSelections.push([agent, account]); return { env: {} }; } },
    index: { get: id => id === 'fixture-search-session' ? { msgs: transcript } : undefined },
    unifiedVault: { prepareLaunch: async () => ({}) },
    ensureAgySwap: async () => {}, codexExe: () => 'unused.exe', agyExe: () => 'unused.exe', cleanEnv: () => ({}),
    startProjectTaskById: async (id, taskId) => { launches.push(taskId); return { id: 'fixture' }; },
    generatePlan: async (_exe, draft) => {
      inputs.push(draft);
      await new Promise(resolve => setTimeout(resolve, 350));
      const task = (title, after) => ({ title, detail: 'Verify result', kind: 'dev', after, existingTaskId: '',
        ...(draft.taskSize === 'detailed' && { checks: ['Check reset', 'Check zero results'] }) });
      const answer = draft.goal === 'How is it going?';
      const plan = draft.goal === 'Plan only';
      const reuse = draft.goal === 'Start the existing manual card';
      const versionPlan = draft.goal === 'Plan upgrading to 2.0.0';
      const upgrade = draft.goal === 'Upgrade to 2.0.0 and update health behavior';
      const nextOnly = draft.goal === 'Create next version only';
      return readLeaderPlan(JSON.stringify({ intent: answer ? 'answer' : plan || versionPlan ? 'plan' : 'run',
        versionRequest: versionPlan || upgrade ? '2.0.0' : nextOnly ? 'next' : '',
        reply: answer ? 'Progress summary' : plan ? 'Plan summary' : reuse ? 'Existing work assigned' : versionPlan || upgrade || nextOnly ? 'Version request' : 'Work split',
        tasks: answer || nextOnly ? [] : plan ? [task('Proposed card', [])] : reuse ? [{ ...task('Manual card', []), existingTaskId: 'manual' }]
          : versionPlan || upgrade ? [task('Update health display', [])]
          : [task('Search fix', []), task('Mobile check', [1])] }), draft);
    },
  };
  const { handleProjectRoutes } = require('../routes-projects').createProjectRoutes(hub);
  const fixture = await require('./browser-fixture')(projects, (url, req, res) => {
    if (url.pathname === '/api/local-llm/servers') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(url.searchParams.has('model') ? { efforts: ['auto', 'high'] }
        : { servers: [{ id: 'default', label: 'Fixture LLM', models: ['fixture-model'] }] }));
      return true;
    }
    if (url.pathname==='/api/projects/plan' && process.argv.includes('--approval')) {
      inputs.push('preview');
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify({tasks:[{stage:'planned',detail:'Before coding',termId:'',after:[],id:'demo',title:'Proposed design'}]}));
      return true;
    }
    if (url.pathname !== '/api/projects/leader' && !(url.pathname === '/api/projects' && req.method === 'POST')) return false;
    return handleProjectRoutes(url.pathname, url, req, res, async () => {
      let body = ''; for await (const chunk of req) body += chunk;
      return JSON.parse(body);
    }, (response, status, json) => {
      response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(json));
    }, () => true);
  });
  let browser;
  try {
    browser = await chromium.launch({args:['--disable-gpu']});
    const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${fixture.url}/?t=fixture#projects:${p.id}:board`);
    const panel = page.getByRole('complementary', { name: '메인 에이전트' });
    const input = panel.getByRole('textbox', { name: '프로젝트 요청' });
    const history = page.getByRole('dialog', { name: '프로젝트 대화 기록' });
    const historyButton = panel.getByRole('button', { name: /대화 기록/ });
    const openHistory = async () => {
      await historyButton.click();
      await history.waitFor();
    };
    const closeHistory = () => history.getByRole('button', { name: '닫기', exact: true }).click();
    const readHistory = async reply => {
      await openHistory();
      await history.getByText(reply, { exact: true }).waitFor();
      await closeHistory();
    };
    const board = page.locator('.pj-board');
    await board.waitFor();
    if(recovery){
      await page.setViewportSize({width:360,height:740});
      await openHistory();
      const retry=history.locator('[data-retry-dispatch]');
      await retry.waitFor();
      await history.getByText('검증 통과 0/4건 · 확인 전 4',{exact:true}).waitFor();
      await page.evaluate(()=>{window.copyText=text=>window.reportText=text});
      await history.getByText('결과 복사',{exact:true}).click();
      assert.match(await page.evaluate(()=>window.reportText),/선행 작업 대기 · 서버 전송/);
      await retry.click();
      await retry.waitFor({state:'detached'});
      assert.deepEqual(launches,['a']);
      assert.equal(projects.list()[0].tasks.find(t=>t.id==='manual').stage,'planned');
      assert.equal(inputs.length,0);
      assert.equal(await history.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
      assert.deepEqual(errors,[]);
      console.log('PASS scoped recovery from mobile and per-goal report');
      return;
    }
    if (multiple) {
      await input.waitFor();
      await input.fill('Fix mobile and search');
      await panel.getByText('여러 프로젝트에 계획 요청',{exact:true}).click();
      for(const el of await panel.locator('details[open] input[type=checkbox]').all())await el.check();
      await input.press('Enter');
      await panel.getByText('승인 대기',{exact:true}).nth(1).waitFor();
      assert.equal(launches.length,0);
      assert.equal(inputs.length,2);
      assert.equal(inputs[0].decisions,'Use the shared API');
      assert.equal(inputs[1].decisions,undefined);
      assert.equal(projects.leaderTurns(linked.id)[0].intent,'plan');
      const [alert]=projects.planAttention(linked);
      assert.equal(alert.plan,projects.leaderTurns(linked.id)[0].id);
      await page.evaluate(item=>{
        state.attention=[item];
        const row=attentionItems().attention.find(a=>a.plan===item.plan);
        openAttentionItem(row);
      },require('../attention-seen')({}).identify(alert));
      await history.waitFor();
      await page.waitForFunction(id=>document.activeElement?.dataset.feedRow===id,alert.plan);
      await history.getByText('계획 취소',{exact:true}).click();
      await history.getByText('취소한 계획',{exact:true}).waitFor();
      assert.equal(projects.planAttention(linked).length,0);
      assert.equal(projects.planAttention(p).length,1);
      assert.equal(launches.length,0);
      assert.deepEqual(errors,[]);
      console.log('PASS selected repositories, separate context and approval gates');
      return;
    }
    if (cursor || process.argv.includes('--approval')) {
      if(cursor)await panel.locator('[data-leader-config]').filter({hasText:'Cursor'}).waitFor();
      await input.waitFor();
      await page.setViewportSize({width:375,height:760});
      await input.fill('Fix search and verify mobile');
      const checkbox=panel.getByRole('checkbox',{name:'CLI 계획 기능 사용'});
      await checkbox.focus();
      await checkbox.press('Space');
      assert.equal(await checkbox.isChecked(),true);
      await page.reload();
      await input.waitFor();
      assert.equal(await checkbox.isChecked(),true);
      assert.equal(await input.inputValue(),'Fix search and verify mobile');
      await input.press('Enter');
      const approve=history.getByRole('button',{name:'이 계획대로 실행'});
      await approve.waitFor();
      for(const [width,height] of [[320,520],[844,390],[1280,720],[375,760]]){
        await page.setViewportSize({width,height});
        await page.waitForFunction(()=>{
          const button=document.querySelector('[data-decision=approve]');
          const box=button?.getBoundingClientRect();
          return box && box.top>0 && box.bottom<=innerHeight &&
            button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
        });
        assert.ok(await history.evaluate(el=>[el,el.querySelector('[role=log]')].every(n=>n.scrollWidth<=n.clientWidth+1)));
      }
      assert.equal(launches.length,0);
      assert.equal(inputs.length,1);
      const choices=history.locator('[data-pick-task]');
      await choices.first().uncheck();
      assert.equal(await approve.isVisible(),false);
      await history.getByText('선행 작업 함께 선택',{exact:true}).click();
      assert.equal(await choices.first().isChecked(),true);
      await history.getByRole('button',{name:'작업 1 수정',exact:true}).click();
      if(cursor)assert.equal(inputs[0].agent,'cursor');
      const editor=history.locator('[data-plan-editor]');
      await editor.locator('[name=title]').fill('Improved search');
      await editor.locator('[name=detail]').fill('Edit <search> display');
      const checks=editor.locator('[name=checks]');
      await checks.fill('Check results\nCheck results');
      await editor.getByText('수정 저장').click();
      await editor.getByText(/중복된/).waitFor();
      await checks.fill('Check results\nCheck empty query');
      assert.equal(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth+2),true);
      await editor.getByText('수정 저장').click();
      await editor.waitFor({state:'hidden'});
      await history.getByText('Improved search',{exact:true}).first().waitFor();
      assert.equal(launches.length,0);
      assert.equal(await history.evaluate(el=>el.scrollWidth<=el.clientWidth+2),true);
      await page.reload();
      await page.getByRole('button',{name:/대화 기록.*계획 검토/}).click();
      await page.waitForFunction(()=>document.activeElement?.matches('[data-feed-row]'));
      if(cursor){
        await choices.last().uncheck();
        await page.reload();
        await page.getByRole('button',{name:/대화 기록.*계획 검토/}).click();
        await history.getByRole('button',{name:'선택한 1개 실행'}).click();
        await history.getByText('실행에서 제외한 작업 1개',{exact:true}).waitFor();
        assert.equal(projects.list()[0].tasks.some(t=>t.title==='Mobile check'),false);
      } else await approve.click();
      await approve.waitFor({state:'hidden'});
      assert.equal(inputs.length,1);
      assert.equal(launches.length,1);
      const saved=projects.list()[0].tasks.find(t=>t.title==='Improved search');
      assert.equal(saved.detail,'Edit <search> display');
      assert.deepEqual(saved.checks,['Check results','Check empty query']);
      if(!cursor){
        await page.setViewportSize({width:1240,height:800});
        await page.locator('[data-side-new-project]').click();
        await page.getByLabel('프로젝트 이름').fill('Approval project');
        await page.getByLabel('작업 폴더',{exact:true}).fill(cwd);
        await page.getByLabel('목표·완료 기준').fill('Test');
        await page.getByLabel('CLI 계획 기능 사용 · 실행 전 계획 승인 요청').check();
        await page.getByRole('button',{name:'계획 미리보기',exact:true}).click();
        await page.locator('[data-plan-preview]').getByText(/Proposed design/).first().waitFor();
        assert.equal(projects.list().length,1);
        await page.getByRole('button',{name:'계획으로 만들기',exact:true}).click();
        await page.locator('#projectPick option:checked').filter({hasText:'Approval project'}).waitFor({state:'attached'});
        const added=projects.list().find(pr=>pr.name==='Approval project');
        assert.ok(added.planFirst);
        assert.equal(added.tasks[0].detail,'Before coding');
        assert.equal(launches.length,1);
        assert.equal(inputs.length,2);
      }
      assert.deepEqual(errors,[]);
      console.log('PASS project approval after reload, mobile and keyboard');
      return;
    }
    const tabs = () => page.getByRole('tablist', { name: 'Project 보기' }).getByRole('tab').allTextContents();
    const initialTabs = await tabs();
    await page.getByRole('tab', { name: '터미널 모아보기', exact: true }).click();
    assert.deepEqual(await tabs(), initialTabs);
    await page.getByRole('tab', { name: '칸반 보드', exact: true }).click();
    await panel.waitFor();
    await panel.getByRole('button', { name: '접기' }).click();
    const boardBefore = await board.boundingBox();
    await page.getByRole('button', { name: '메인 채팅', exact: true }).click();
    const boardAfter = await board.boundingBox();
    const blankPanel = await panel.boundingBox();
    assert.equal(boardAfter.width, boardBefore.width);
    assert.ok(blankPanel.height < 160 && boardAfter.y >= blankPanel.y + blankPanel.height);
    assert.equal(await panel.getByRole('log').isVisible(), false);
    await openHistory();
    await history.getByText('아직 대화 기록이 없습니다.').waitFor();
    await closeHistory();
    assert.equal(await panel.getByLabel('작업 크기').inputValue(), 'detailed');
    await panel.getByLabel('작업 크기').selectOption('parallel');
    await input.fill('Fix search and verify mobile');
    await input.press('Enter');
    await page.getByRole('tab', { name: '작업 흐름' }).click();
    assert.deepEqual(await tabs(), initialTabs);
    await panel.getByRole('button', { name: '대화 기록 · 새 답변', exact: true }).waitFor();
    assert.equal(await panel.getByRole('log').isVisible(), false);
    assert.equal(await input.inputValue(), '');
    await page.locator('#projectContent').getByRole('button',{ name:'Search fix', exact:true }).waitFor();
    let saved = projects.list()[0];
    const first = saved.tasks.find(task => task.title === 'Search fix');
    const second = saved.tasks.find(task => task.title === 'Mobile check');
    assert.equal(first.stage, 'doing');
    assert.deepEqual(second.after, [first.id]);
    assert.deepEqual(launches, [first.id]);
    assert.equal(inputs[0].taskSize, 'parallel');
    await panel.getByLabel('작업 크기').selectOption('auto');
    assert.equal(saved.autopilot, false);
    const content = page.locator('#projectContent');
    const contentBeforeHistory = await content.boundingBox();
    await openHistory();
    await history.getByText('Work split', { exact: true }).waitFor();
    assert.equal((await content.boundingBox()).y, contentBeforeHistory.y);
    await historyButton.getByText('대화 기록', { exact: true }).waitFor();
    saved = projects.save({ ...saved, tasks: saved.tasks.map(task => task.id === first.id
      ? { ...task, lastSessionId: 'fixture-search-session' } : task) });
    projects.remember([{ projectId: p.id, taskId: first.id, sessionId: 'fixture-search-session' }]);
    const cardLink=history.locator('[data-related-card]').first();
    await cardLink.scrollIntoViewIfNeeded();
    const top=await panel.getByRole('log').evaluate(el=>el.scrollTop);
    await cardLink.click();
    await page.locator('.drw-backdrop [data-drw-close]').first().click();
    await history.waitFor();
    assert.ok(Math.abs(top-await panel.getByRole('log').evaluate(el=>el.scrollTop))<3);
    const firstConversation = panel.locator('[data-leader-card]').filter({ hasText: 'Search fix' });
    await panel.locator('.pj-leader-card-preview').filter({ hasText: 'I found the search bottleneck.' }).waitFor();
    await firstConversation.locator('summary').click();
    await firstConversation.getByText('Check the search flow.', { exact: true }).waitFor();
    assert.equal(await firstConversation.getByRole('button', { name: '전체 대화 열기' }).getAttribute('data-leader-session'), 'fixture-search-session');
    transcript.push({ role: 'assistant', text: 'I am verifying the fix.' });
    await firstConversation.getByText('I am verifying the fix.', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await history.waitFor({ state: 'hidden' });
    await panel.waitFor();
    saved = projects.save({ ...saved, tasks: saved.tasks.map(task => task.id === first.id ? { ...task, stage: 'done' } : task) });
    await Promise.all((await checkAutopilotCompletions(hub)).map(item => item.promise));
    assert.deepEqual(launches, [first.id, second.id]);

    await panel.getByLabel('작업 크기').selectOption('detailed');
    await input.fill('Plan only');
    await panel.getByRole('button', { name: '보내기', exact: true }).click();
    await openHistory();
    await history.getByText('Proposed card', { exact: true }).waitFor();
    await history.locator('.pj-checks summary').click();
    await history.getByText('Check zero results', { exact: false }).last().waitFor();
    await closeHistory();
    await panel.getByLabel('작업 크기').selectOption('auto');
    assert.equal(projects.list()[0].tasks.length, 3);
    const revisionBeforeStatus = projects.list()[0].revision;
    await input.fill('How is it going?');
    await input.press('Enter');
    await readHistory('Progress summary');
    assert.equal(projects.list()[0].revision, revisionBeforeStatus);
    assert.equal(inputs[2].leaderHistory[0].request, 'Fix search and verify mobile');
    assert.equal(inputs[2].existingPlan.tasks.find(task => task.title === 'Mobile check').stage, 'doing');

    const firstRequest = projects.leaderTurns(p.id)[0];
    const duplicate = await page.request.post(`${fixture.url}/api/projects/leader`, { data: { ...firstRequest, projectId: p.id } });
    assert.equal(duplicate.status(), 200);
    assert.equal(inputs.length, 3);
    const current = projects.list()[0];
    projects.save({ ...current, tasks: current.tasks.map(task => task.id === second.id ? { ...task, stage: 'done' } : task) });
    await input.fill('Start the existing manual card');
    await input.press('Enter');
    await openHistory();
    await history.getByText('Start the existing manual card', { exact: true }).waitFor();
    await history.locator('li').filter({ hasText: 'Manual card' }).waitFor();
    await closeHistory();
    assert.deepEqual(launches, [first.id, second.id, 'manual']);
    assert.equal(projects.list()[0].tasks.length, 3);
    await page.getByRole('button', { name: '새 버전', exact: true }).click();
    await page.getByRole('dialog', { name: '새 버전', exact: true }).getByRole('button', { name: '버전 생성', exact: true }).click();
    await page.waitForURL(/:board:1\.0\.0$/);
    await readHistory('Progress summary');
    assert.equal(await panel.locator('[data-leader-version]').textContent(), 'v1.0.0');
    assert.equal(fs.readFileSync(path.join(projects.list()[0].versions[0].workspace, 'README.md'), 'utf8'), 'fixture');
    const settings = page.getByRole('dialog', { name: '메인 에이전트 실행 설정', exact: true });
    const settingsButton = panel.getByRole('button', { name: '실행 설정', exact: true });
    await settingsButton.click();
    const initialConfig = await panel.locator('[data-leader-config]').innerText();
    await settings.getByLabel('메인 에이전트 실행 방식').selectOption('agy');
    await settings.locator('[data-pj-summary]').filter({hasText:/AGY|Antigravity/}).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await panel.locator('[data-leader-config]').innerText(),initialConfig);
    await settingsButton.click();
    await settings.getByLabel('메인 에이전트 실행 방식').selectOption('agy');
    await settings.getByLabel('CLI 계정').selectOption('agy-a');
    await settings.locator('[name=modelPick]').selectOption('gemini-4-neon-high');
    await settings.locator('[name=effort]').selectOption('high');
    await settings.getByRole('button', { name: '저장', exact: true }).click();
    await settings.waitFor({ state: 'detached' });
    const preferences = { agent: 'agy', account: 'agy-a', model: 'gemini-4-neon-high', effort: 'high' };
    assert.deepEqual(projects.leaderSettings(p.id), preferences);
    await panel.locator('[data-leader-config]').filter({ hasText: /Test account.*gemini-4-neon-high/ }).waitFor();
    assert.equal(projects.list()[0].agent, 'codex');

    await input.fill('Plan upgrading to 2.0.0');
    await input.press('Enter');
    await readHistory('제안 버전 v2.0.0');
    assert.equal(projects.list()[0].versions.length, 1);
    assert.deepEqual(authSelections.at(-1), ['agy', 'agy-a']);
    assert.deepEqual([inputs.at(-1).agent, inputs.at(-1).model, inputs.at(-1).effort], ['agy', 'gemini-4-neon-high', 'high']);
    await input.fill('Upgrade to 2.0.0 and update health behavior');
    await input.press('Enter');
    await page.waitForURL(/:board:2\.0\.0$/);
    await readHistory('v2.0.0 작업 폴더 생성');
    const upgraded = projects.list()[0].versions.find(version => version.number === '2.0.0');
    assert.equal(fs.readFileSync(path.join(upgraded.workspace, 'README.md'), 'utf8'), 'fixture');
    const health = projects.list()[0].tasks.find(task => task.title === 'Update health display');
    assert.equal(health.version, '2.0.0');
    assert.equal(launches.at(-1), health.id);
    const versionRequest = projects.leaderTurns(p.id).find(turn => turn.targetVersion === '2.0.0');
    const launchCount = launches.length;
    const replay = await page.request.post(`${fixture.url}/api/projects/leader`, { data: { ...versionRequest, projectId: p.id } });
    assert.equal((await replay.json()).turn.targetVersion, '2.0.0');
    assert.equal(launches.length, launchCount);
    await input.fill('Create next version only');
    await input.press('Enter');
    await page.waitForURL(/:board:2\.0\.1$/);
    assert.equal(projects.list()[0].tasks.some(task => task.version === '2.0.1'), false);
    await page.setViewportSize({ width: 390, height: 800 });
    const bounds = await panel.boundingBox();
    assert.ok(bounds.width <= 390 && bounds.height <= 800);
    await openHistory();
    const historyBounds = await history.boundingBox();
    assert.ok(historyBounds.x >= 0 && historyBounds.x + historyBounds.width <= 390 && historyBounds.y >= 0);
    await closeHistory();
    await panel.getByRole('button', { name: '접기' }).click();
    await panel.waitFor({ state: 'hidden' });
    await page.getByRole('tab', { name: '작업 흐름' }).click();
    await page.getByRole('button', { name: '메인 채팅', exact: true }).click();
    await readHistory('Progress summary');
    await page.reload();
    await panel.waitFor();
    await history.waitFor({ state: 'hidden' });
    await readHistory('Work split');
    await settingsButton.click();
    assert.equal(await settings.getByLabel('메인 에이전트 실행 방식').inputValue(), 'agy');
    assert.equal(await settings.getByLabel('CLI 계정').inputValue(), 'agy-a');
    await settings.getByLabel('메인 에이전트 실행 방식').selectOption('');
    await settings.getByRole('button', { name: '저장', exact: true }).click();
    await settings.waitFor({ state: 'detached' });
    assert.equal(projects.leaderSettings(p.id), null);
    await settingsButton.click();
    await settings.getByLabel('메인 에이전트 실행 방식').selectOption('local');
    await settings.getByLabel('API 모델').selectOption('fixture-model');
    await settings.getByRole('button', { name: '저장', exact: true }).click();
    await settings.waitFor({ state: 'detached' });
    assert.equal(projects.leaderSettings(p.id).agent, 'local');
    await panel.locator('[data-leader-config]').filter({ hasText: /fixture-model/ }).waitFor();
    await input.fill('Draft kept inside this project');
    await panel.getByRole('button', { name: '접기' }).click();
    await page.getByRole('tab', { name: '칸반 보드' }).click();
    await page.getByRole('button', { name: '메인 채팅', exact: true }).click();
    assert.equal(await input.inputValue(), 'Draft kept inside this project');
    await panel.getByRole('button', { name: '접기' }).click();
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.getByRole('button', { name: 'Project 메뉴', exact: true }).click();
    assert.equal(await page.getByRole('menuitem', { name: 'Role 하네스', exact: true }).count(), 1);
    assert.equal(await page.getByRole('menuitem', { name: '상위 메뉴', exact: true }).count(), 0);
    await page.keyboard.press('Escape');
    await page.locator('[data-side-new-project]').click();
    await page.getByLabel('프로젝트 이름').fill('Separate project');
    await page.click('.pj-project-options > summary');
    await page.getByLabel('Project 기본 CLI').selectOption('cursor');
    await page.getByLabel('작업 폴더', { exact: true }).fill(cwd);
    await page.getByLabel('목표·완료 기준').fill('A separate project');
    await page.getByRole('button', { name: '프로젝트 만들기', exact: true }).click();
    await page.locator('#projectPick option:checked').filter({ hasText: 'Separate project' }).waitFor({ state: 'attached' });
    await panel.waitFor();
    assert.equal(await input.inputValue(), '');
    assert.equal(await panel.getByText('Work split', { exact: true }).count(), 0);
    assert.equal(projects.list().find(project => project.name === 'Separate project').tasks.length, 0);
    await panel.locator('[data-leader-config]').filter({ hasText: '설계용 CLI 또는 API 선택' }).waitFor();
    await input.fill('Keep this request');
    await input.press('Enter');
    const planner = settings.getByLabel('메인 에이전트 실행 방식');
    await planner.waitFor();
    assert.equal(await planner.inputValue(), '');
    assert.equal(await planner.evaluate(field => field.required), true);
    await planner.selectOption('codex');
    await settings.getByRole('button', { name: '저장', exact: true }).click();
    await settings.waitFor({ state: 'detached' });
    assert.equal(await input.inputValue(), 'Keep this request');
    assert.equal(inputs.length, 7);
    await page.evaluate(() => { (state.features ||= {}).projectApiTasks = true; });
    await page.locator('#projectAdd').click();
    const taskDialog = page.getByRole('dialog', { name: '새 작업', exact: true });
    await taskDialog.getByLabel('작업 제목').fill('Local project card');
    await taskDialog.locator('[data-task-options] > summary').click();
    await taskDialog.getByLabel('실행 방식').selectOption('local');
    await taskDialog.getByLabel('API 모델').selectOption('fixture-model');
    await taskDialog.getByRole('button', { name: '저장', exact: true }).click();
    await taskDialog.waitFor({ state: 'detached' });
    assert.equal(projects.list().find(project => project.name === 'Separate project').tasks[0].apiExecution.agent, 'local');
    assert.deepEqual(errors, []);
    console.log('PASS project leader: version scope, dependent dispatch, plan-only, dedup, continued conversation, mobile');
  } finally {
    await browser?.close();
    await fixture.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
