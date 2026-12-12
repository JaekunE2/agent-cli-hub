'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  let authFailed = true, mailRequests = 0, cliRequests = 0, cliFailed = false;
  const app = await fixture({ list: () => [], hidden: () => new Set() }, async (url, req, res) => {
    const json = (value, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); return true; };
    if (url.pathname === '/api/apps') return json({ apps: [{ id: 'openclaw', env: {} }] });
    if (url.pathname.endsWith('/api/openclaw/run')) {
      cliRequests++;
      if (cliFailed) return json({ ok: false, error: 'Fixture CLI unavailable' });
      return json({ outputName: 'openclaw-fixture.md', output: JSON.stringify({ conversation_id: 'fixture', status: 'SUCCESS', response: '', denied_actions: [{ display_name: 'Bash' }] }) });
    }
    if (url.pathname.endsWith('/api/status')) return json({ env: { engines: { agy: { found: true } } } });
    if (url.pathname === '/api/assistant/status') return json({ naverMail: { connected: true, authFailed } });
    if (url.pathname !== '/api/naver-mail/messages') return false;
    mailRequests++;
    if (authFailed) return json({ error: '네이버 메일 인증 실패', code: 'NAVER_AUTH_FAILED' }, 502);
    return json({ ok: true, items: [{ from: 'fixture', subject: 'IMAP test message', date: '2026-12-02', unread: true }] });
  });
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage();
    await page.route('**/*', route => new URL(route.request().url()).origin === app.url
      ? route.continue() : route.abort());
    await page.goto(app.url + '/?t=fixture');
    // The widget left public/ in efbfe523. Only mount the compatibility fixture in this isolated page.
    if (!await page.locator('#ocFab').count()) {
      const widget = process.env.HUB_OPENCLAW_WIDGET
        ? require('node:fs').readFileSync(process.env.HUB_OPENCLAW_WIDGET, 'utf8')
        : require('node:child_process').execFileSync('git', ['cat-file', 'blob', '1c4d55416ecec193e90d545b691cfcb6b870efb7'],
          { cwd: __dirname, encoding: 'utf8', windowsHide: true });
      await page.addScriptTag({ content: widget });
    }
    await page.locator('#ocFab').press('Enter');
    const input = page.locator('#ocPrompt');
    const chat = page.locator('#ocChat');
    const status = page.locator('#ocRunStatePill');
    await input.fill('네이버 메일 읽어봐');
    await input.press('Enter');
    await chat.getByText(/네이버 메일 조회 실패: .*인증 실패/).waitFor();
    assert.equal(await status.textContent(), '네이버 메일 조회 실패');
    assert.match(await status.getAttribute('class'), /is-err/);
    assert.equal(mailRequests, 1);
    assert.equal(cliRequests, 0);
    authFailed = false;
    await input.fill('최근 네이버 메일 확인해줘');
    await input.press('Enter');
    await chat.getByText(/IMAP test message/).waitFor();
    assert.equal(await status.textContent(), '네이버 메일 조회 완료');
    assert.match(await status.getAttribute('class'), /is-ok/);
    assert.equal(mailRequests, 2);
    assert.equal(cliRequests, 0);
    await input.fill('다른 일반 요청');
    await input.press('Enter');
    await chat.getByText(/CLI가 도구 실행을 거부해 요청을 완료하지 못했습니다.*Bash/).waitFor();
    assert.equal(cliRequests, 1);
    assert.match(await status.textContent(), /실패/);
    assert.doesNotMatch(await chat.textContent(), /openclaw-fixture\.md|denied_actions/);
    cliFailed = true;
    await input.fill('컨트롤러 오류 확인');
    await input.press('Enter');
    await chat.getByText(/요청 실패.*Fixture CLI unavailable/).waitFor();
    assert.match(await status.getAttribute('class'), /is-err/);
    console.log('PASS Naver mail uses the Hub connector and an empty denied CLI reply shows an error');
  } finally { await browser?.close(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
