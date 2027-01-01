'use strict';
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const bridge = fs.readFileSync(path.join(__dirname, '..', 'public', 'artifact-element-bridge.js'), 'utf8');
  // Keep the filter rows in every overview, including refreshes started before step 7.
  const terms = [
    { id: '55', agent: 'codex', title: '실행중세션', cwd: 'D:/repo-main', startedAt: 5500, exited: null, status: 'busy', subagents: { running: 1, total: 2 } },
    { id: '56', agent: 'claude', title: '확인필요세션', exited: null, status: 'idle', needsInput: true, cwd: 'D:/repo-main' },
    { id: '57', agent: 'agy', title: '완료세션', exited: null, status: 'idle', unreadDone: true, cwd: 'D:/repo-main' },
  ];
  const subagents = [
    { id: 'sub-1', name: 'Codebase Researcher', status: 'running', description: '검색 중' },
    { id: 'sub-2', name: 'UI Verifier', status: 'done', description: '검증 완료' },
  ];
  const reviewQueries = [];
  const removedWorktrees = [];
  const app = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() }, async (url, req, res) => {
    if (url.pathname === '/fixture-design.html' && url.searchParams.get('hub_menu') === '1') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><main><div class="card">
        <button class="primary save-btn" style="padding:8px 16px;border-radius:6px;font-size:14px"
          value="private-value">저장하기<span hidden>private-text</span></button>
      </div><input id="draft" style="position:absolute;top:80px;left:8px" value="private-input"></main><script>${bridge}</script>`);
      return true;
    }
    if (url.pathname === '/api/overview') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({terms, live:[], consoles:[], consolesOff:true}));
      return true;
    }
    if (url.pathname === '/api/session/subagents') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({subagents}));
      return true;
    }
    if (url.pathname === '/api/sessions/term%3A55/folders') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ primaryCwd: 'D:/repo-main', referenceDirs: ['D:/repo-ref'] }));
      return true;
    }
    if (url.pathname === '/api/git/review') {
      const cwd = url.searchParams.get('cwd') || '';
      reviewQueries.push(cwd);
      const isRef = cwd.includes('repo-ref');
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({
        ok: true,
        root: cwd || 'D:/repo-main',
        branch: isRef ? 'ref-branch' : 'hub-branch-123',
        ahead: 1,
        staged: [],
        unstaged: [],
        untracked: [],
        checkpoints: [],
        worktreeDetails: [
          { path: 'D:/repo-origin', branch: 'main', name: 'repo-origin', isMain: true, safety: 'protected' },
          { path: 'D:/repo-main', branch: 'hub-branch-123', name: 'hub-branch-123', isMain: false, safety: 'safe', hasActiveTerm: false },
        ],
        worktreeCounts: { total: 2, safe: 1, referenced: 0, protected: 0 },
      }));
      return true;
    }
    if (url.pathname === '/api/git/push') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: true, branch: 'hub-branch-123' }));
      return true;
    }
    if (url.pathname === '/api/git/worktree/remove') {
      let raw = '';
      for await (const c of req) raw += c;
      removedWorktrees.push(JSON.parse(raw));
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: true }));
      return true;
    }
  });

  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const page = await browser.newPage({serviceWorkers:'block'});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
    await page.goto(app.url);
    await page.waitForFunction(()=>booted && state.terms.length===3 && state.unreadTerms.has('57'));

    // 1. Diff inline comments batch send
    await page.evaluate(() => {
      window.stageReviewInChat = (text) => { window.draft = text; return true; };
      const drawer = openDrawer({ title: 'diff-batch', bodyHTML: '<pre id="f1"></pre><div id="c1"></div>' });
      const pre = drawer.querySelector('#f1');
      const lines = ['@@ -10,3 +10,3 @@', ' keep', '-oldLine', '+newLine'];
      lines.forEach((l) => { const d = document.createElement('div'); d.textContent = l; pre.append(d); });
      mountDiffComments(pre, { lines, file: 'src/app.js', version: 'v1' });
    });
    await page.locator('#f1 div').nth(2).click();
    await page.fill('#c1 input', '변수명을 명확하게 바꿔주세요');
    await page.click('[data-gr-queue]');
    await page.locator('#f1 div').nth(3).click();
    await page.fill('#c1 input', '예외 처리도 추가해 주세요');
    await page.click('[data-gr-queue]');
    assert.equal(await page.locator('#f1 .has-note').count(), 2);
    await page.getByText('모아둔 코멘트 2건').waitFor();
    await page.click('[data-gr-batch-send]');
    const draft = await page.evaluate(() => window.draft);
    assert.match(draft, /Diff 인라인 코멘트 2건/);
    assert.match(draft, /src\/app\.js:-11/);
    assert.match(draft, /src\/app\.js:\+11/);
    assert.equal(await page.locator('#f1 .has-note').count(), 0);
    await page.keyboard.press('Escape');

    // 2. Region picker, sandboxed preview and comment metadata
    await page.evaluate(() => {
      const d = openDrawer({title:'design', bodyHTML:
        '<div><iframe sandbox="allow-scripts"></iframe></div><div id="controls"></div>'});
      d.querySelector('iframe').src = artifactPreviewUrl('/fixture-design.html');
      const dispose = startArtifactRegionReview({
        initial:d.querySelector('iframe'), slot:d.querySelector('#controls'), item:{kind:'html'},
        isActive:()=>d.isConnected, onStop:()=>d.close(), onSubmit:message=>{window.designNote=message;},
      });
      d.addEventListener('close',dispose,{once:true});
    });
    await page.frameLocator('.review-stage iframe').locator('.save-btn').waitFor();
    await page.getByRole('button',{name:'요소 지정'}).click();
    await page.locator('.review-overlay').click({position:{x:22,y:20}});
    const outline = page.locator('.review-element-outline');
    await outline.waitFor();
    const selected = await outline.boundingBox();
    // A different request must not move the current outline or expose input values.
    await page.evaluate(() => {
      const frame = document.querySelector('.review-stage iframe').contentWindow;
      const request = Number.MAX_SAFE_INTEGER;
      window.addEventListener('message', function capture({source,data}) {
        if (source !== frame || data?.type !== 'hub-review-element' || data.request !== request) return;
        window.removeEventListener('message', capture);
        window.otherElement = data;
      });
      frame.postMessage({type:'hub-review-element-request', request, x:20, y:90}, '*');
    });
    await page.waitForFunction(()=>window.otherElement);
    const other = await page.evaluate(()=>window.otherElement);
    assert.equal(other.selector, '#draft');
    assert.doesNotMatch(JSON.stringify(other), /private-input/);
    assert.deepEqual(await outline.boundingBox(), selected);
    await page.locator('.review-controls textarea').fill('여백 줄이기');
    await page.locator('.review-controls button.primary').click();
    const note = await page.evaluate(()=>window.designNote);
    assert.match(note, /HTML 요소: button\.primary\.save-btn/);
    assert.match(note, /텍스트: "저장하기"/);
    assert.match(note, /font:14px .*radius:6px/);
    assert.match(note, /HTML: `<button>`/);
    assert.doesNotMatch(note, /private-value|private-text/);
    assert.match(note, /코멘트: 여백 줄이기/);
    await page.keyboard.press('Escape');

    // 3. Command Palette Attention group & Alt+A cycle
    await page.evaluate(() => {
      window._openedAtt = [];
      window.attentionItems = () => ({
        replies: [
          { key: 'term:101', title: 'Alpha 세션', reason: '승인 필요', tab: 'screen' },
          { key: 'term:102', title: 'Beta 세션', reason: '입력 필요', tab: 'screen' },
        ],
        attention: [],
      });
      window.openAttentionItem = (it) => {
        window._openedAtt.push(it.key);
        const [kind, id] = it.key.split(':');
        state.sel = { kind, id };
      };
    });
    await page.keyboard.press('Alt+a');
    await page.keyboard.press('Alt+a');
    assert.deepEqual(await page.evaluate(() => window._openedAtt), ['term:101', 'term:102']);
    await page.keyboard.press('Control+k');
    await page.locator('.cmdk-grp', { hasText: '확인 필요' }).waitFor();
    await page.locator('.cmdk-item', { hasText: 'Alpha 세션' }).waitFor();
    await page.keyboard.press('Escape');

    // 4. Active session subagent shortcut, details and finished state
    await page.evaluate(()=>select({kind:'term',id:'55'},'chat'));
    const subBadge = page.locator('[data-ts-subagents]');
    await subBadge.press('Enter');
    const live = page.locator('.ts-subagent-list [data-ts-item="sub-1"]');
    await live.waitFor();
    assert.equal(await subBadge.getAttribute('aria-label'), '실행 중인 서브에이전트 1개 보기');
    assert.match(await live.textContent(), /Codebase Researcher/);
    assert.match(await live.textContent(), /검색 중/);
    await page.keyboard.press('Escape');
    assert.equal(await subBadge.getAttribute('aria-expanded'),'false');
    subagents[0].status = 'done';
    terms[0].subagents.running = 0;
    await subBadge.press('Enter');
    await page.locator('[data-ts-subagents][aria-label="서브에이전트"]').waitFor();
    assert.equal(await subBadge.locator('.dot').isVisible(),false);
    assert.equal(await page.locator('.subagent-jump').isVisible(), false);
    await page.keyboard.press('Escape');

    // 5. New term drawer isolated worktree toggle
    await page.evaluate(() => openNewTermDrawer('D:/repo-main'));
    const wtCheck = page.locator('#nWorktree');
    await wtCheck.waitFor();
    await wtCheck.check();
    assert.match(await page.locator('.nt-summary summary').textContent(), /격리 worktree/);
    await wtCheck.uncheck();
    assert.doesNotMatch(await page.locator('.nt-summary summary').textContent(), /격리 worktree/);
    await page.keyboard.press('Escape');

    // 6. Multi-repo Git review selector & post-push worktree cleanup prompt
    await page.evaluate(() => {
      const d = openDrawer({ title: 'git-multi', bodyHTML: '<div id="grHost"></div>' });
      mountGitReviewPanel(d.querySelector('#grHost'), { cwd: 'D:/repo-main', compact: true, sessionKey: 'term:55' });
    });
    const repoSel = page.locator('[data-gr-repo-pick]');
    await repoSel.waitFor();
    await repoSel.selectOption('D:/repo-ref');
    await page.getByText('ref-branch', { exact: true }).waitFor();
    await repoSel.selectOption('D:/repo-main');
    await page.getByText('hub-branch-123').first().waitFor();
    assert.deepEqual(reviewQueries.slice(-3), ['D:/repo-main','D:/repo-ref','D:/repo-main']);
    await page.click('[data-gr-push]');
    await page.click('.hub-confirm [value=ok]');
    await page.locator('[data-gr-post-push-rm]').waitFor();
    await page.click('[data-gr-post-push-rm]');
    await page.locator('.hub-confirm [value=ok]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.hub-confirm').waitFor({state:'detached'});
    assert.equal(removedWorktrees.length, 0);
    await page.click('[data-gr-post-push-rm]');
    await page.click('.hub-confirm [value=ok]');
    await page.locator('[data-gr-post-push-rm]').waitFor({ state: 'detached' });
    assert.equal(removedWorktrees.length, 1);
    assert.equal(removedWorktrees[0].path, 'D:/repo-main');
    assert.equal(removedWorktrees[0].ownerTerm, '55');
    assert.equal(removedWorktrees[0].ownerStarted, 5500);
    assert.equal(removedWorktrees[0].force, false);
    await page.keyboard.press('Escape');

    // 7. Sidebar 1-click status filter chips (replacing old hint text)
    await page.locator('#side [data-sfilt=""][aria-pressed=true]').waitFor();
    assert.equal(await page.locator('#side .side-filter-hint').count(), 0);
    await page.locator('#side [data-sfilt="busy"]').click();
    assert.equal(await page.locator('#side .side-history .srow').count(), 1);
    assert.match(await page.locator('#side .side-history .srow').first().textContent(), /실행중세션/);
    await page.locator('#side [data-sfilt="attention"]').click();
    assert.equal(await page.locator('#side .side-history .srow').count(), 1);
    assert.match(await page.locator('#side .side-history .srow').first().textContent(), /확인필요세션/);
    await page.locator('#side [data-sfilt="done"]').click();
    assert.equal(await page.locator('#side .side-history .srow').count(), 1);
    assert.match(await page.locator('#side .side-history .srow').first().textContent(), /완료세션/);
    await page.locator('#side [data-sfilt=""]').click();
    assert.ok((await page.locator('#side .side-history .srow').count()) >= 3);

    // 8. Chat composer + Hub native <dialog> promptHubInput
    const promptVal = await page.evaluate(async () => {
      const p = promptHubInput({ title: '테스트 입력', placeholder: '값 입력', action: '적용' });
      const dlg = document.querySelector('dialog.hub-prompt-dialog[open]');
      const inp = dlg.querySelector('[data-hub-prompt-in]');
      inp.value = '빠른 지시 확인';
      dlg.querySelector('button[value="ok"]').click();
      return await p;
    });
    assert.equal(promptVal, '빠른 지시 확인');

    await page.evaluate(() => {
      const d = openDrawer({ title: 'composer', bodyHTML: '<div id="cbHost"></div>' });
      mountChatComposer({ barHost: d.querySelector('#cbHost'), termId: '55', agent: 'codex', cwd: 'D:/repo-main' });
    });
    assert.equal(await page.locator('#cbHost [data-chat-quick-bar], #cbHost [data-quick-add]').count(), 0);
    assert.equal(await page.locator('#cbHost textarea[data-chat-prompt]').count(), 1);
    assert.match(await page.locator('#cbHost [data-chat-conn]').textContent(), /전송 시 대기열/);
    await page.keyboard.press('Escape');

    assert.deepEqual(errors,[]);
    console.log('PASS all 8 Orca + Convenience UX improvements');
  } finally {
    await browser.close();
    await app.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
