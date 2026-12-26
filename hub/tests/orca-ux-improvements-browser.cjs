'use strict';
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const artifactsSrc = fs.readFileSync(path.join(__dirname, '..', 'artifacts.js'), 'utf8');
  const bridgeMatch = artifactsSrc.match(/const REVIEW_ELEMENT_BRIDGE = `([\s\S]*?)`;/);
  assert.ok(bridgeMatch, 'REVIEW_ELEMENT_BRIDGE not found');
  const bridgeHtml = bridgeMatch[1].replace(/\\\\/g, '\\');

  const reviewQueries = [];
  const removedWorktrees = [];
  const app = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() }, async (url, req, res) => {
    if (url.pathname === '/fixture-design.html') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><html><body><main><div class="card"><button class="primary save-btn" style="padding:8px 16px;border-radius:6px;font-size:14px">저장하기</button></div></main>${bridgeHtml}</body></html>`);
      return true;
    }
    if (url.pathname === '/api/session/subagents') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify([
        { id: 'sub-1', name: 'Codebase Researcher', status: 'running', description: '검색 중' },
        { id: 'sub-2', name: 'UI Verifier', status: 'done', description: '검증 완료' },
      ]));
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

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(app.url);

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

    // 2. Design Mode Element Picker (non-#id element with CSS & HTML metadata)
    const designResult = await page.evaluate(async () => {
      const iframe = document.createElement('iframe');
      iframe.src = '/fixture-design.html';
      iframe.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:200px;border:0;z-index:9999';
      document.body.append(iframe);
      await new Promise((r) => { iframe.onload = r; });
      const btnRect = iframe.contentDocument.querySelector('button.save-btn').getBoundingClientRect();
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('bridge timeout')), 3000);
        window.addEventListener('message', (ev) => {
          if (ev.data?.type === 'hub-review-element' && ev.data.request === 42) {
            clearTimeout(timer);
            iframe.remove();
            resolve(ev.data);
          }
        });
        iframe.contentWindow.postMessage({
          type: 'hub-review-element-request',
          request: 42,
          x: btnRect.left + btnRect.width / 2,
          y: btnRect.top + btnRect.height / 2,
        }, '*');
      });
    });
    assert.match(designResult.selector, /button\.primary\.save-btn/);
    assert.equal(designResult.meta.text, '저장하기');
    assert.equal(designResult.meta.styles.fontSize, '14px');
    assert.equal(designResult.meta.styles.borderRadius, '6px');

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

    // 4. Sidebar subagent live badge & quick jump
    await page.evaluate(() => {
      state.terms = [{
        id: '55', agent: 'codex', title: '메인 작업', exited: null, status: 'busy',
        cwd: 'D:/repo-main', subagents: { running: 1, total: 2 },
      }];
      renderSide();
    });
    const subBadge = page.locator('#side [data-side-subagents="55"]');
    await subBadge.waitFor();
    assert.match(await subBadge.textContent(), /서브 1 실행/);
    await subBadge.click();
    await page.getByText('Codebase Researcher').waitFor();
    await page.getByText('검색 중', {exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.evaluate(() => { state.terms[0].subagents.running=0; renderSide(); });
    await subBadge.waitFor({state:'detached'});

    // 5. New term drawer isolated worktree toggle
    await page.evaluate(() => openNewTermDrawer('D:/repo-main'));
    const wtCheck = page.locator('#nWorktree');
    await wtCheck.waitFor();
    await wtCheck.check();
    assert.match(await page.locator('.nt-summary summary').textContent(), /격리 worktree/);
    await page.keyboard.press('Escape');

    // 6. Multi-repo Git review selector & post-push worktree cleanup prompt
    await page.evaluate(() => {
      window.confirmHubAction = async () => true;
      const d = openDrawer({ title: 'git-multi', bodyHTML: '<div id="grHost"></div>' });
      mountGitReviewPanel(d.querySelector('#grHost'), { cwd: 'D:/repo-main', compact: true, sessionKey: 'term:55' });
    });
    const repoSel = page.locator('[data-gr-repo-pick]');
    await repoSel.waitFor();
    await repoSel.selectOption('D:/repo-ref');
    await page.getByText('ref-branch', { exact: true }).waitFor();
    await repoSel.selectOption('D:/repo-main');
    await page.getByText('hub-branch-123').first().waitFor();
    await page.click('[data-gr-push]');
    await page.locator('[data-gr-post-push-rm]').waitFor();
    await page.click('[data-gr-post-push-rm]');
    await page.locator('[data-gr-post-push-rm]').waitFor({ state: 'detached' });
    assert.equal(removedWorktrees.length, 1);
    assert.equal(removedWorktrees[0].path, 'D:/repo-main');
    await page.keyboard.press('Escape');

    // 7. Sidebar 1-click status filter chips (replacing old hint text)
    await page.evaluate(() => {
      state.sideStatusFilter = '';
      state.unreadTerms = new Set(['57']);
      state.terms = [
        { id: '55', agent: 'codex', title: '실행중세션', exited: null, status: 'busy', cwd: 'D:/repo-main' },
        { id: '56', agent: 'claude', title: '확인필요세션', exited: null, status: 'idle', needsInput: true, cwd: 'D:/repo-main' },
        { id: '57', agent: 'agy', title: '완료세션', exited: null, status: 'idle', cwd: 'D:/repo-main' },
      ];
      renderSide();
    });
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

    console.log('PASS all 8 Orca + Convenience UX improvements');
  } finally {
    await browser.close();
    await app.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
