'use strict';

const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  const requests = [];
  let failDelivery = false;
  const workspaceCommand = '/workspace-' + 'check-'.repeat(12) + 'report';
  const term = { id: '2', title: 'Fixture', agent: 'codex', status: 'idle', exited: null,
    sessionId: 'aaaaaaaa-bbbb-cccc-dddd-000000000002', cwd: 'D:\\Fixture', cols: 80, rows: 24 };
  const app = await fixture({ list: () => [], hidden: () => new Set() }, async (url, req, res) => {
    const json = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); return true; };
    if (url.pathname === '/api/overview') return json({ terms: [term], live: [], consoles: [] });
    if (url.pathname === '/api/slash-commands') return json({ commands: [{ command: workspaceCommand, takesArgs: true }] });
    if (url.pathname !== '/api/term/send') return false;
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(JSON.parse(body));
    if (failDelivery) return json({ ok: false, error: 'fixture rejection', delivery: 'not-sent' });
    return json({ ok: true });
  });
  let browser;
  try {
    browser = await chromium.launch({args:['--disable-gpu']});
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(app.url + '/?t=fixture&open=t:2&tab=chat');
    const input = page.locator('[data-chat-prompt]:visible');
    const goal = page.getByRole('option').filter({ has: page.locator('strong', { hasText: /^\/goal$/ }) });
    const status = page.locator('[data-chat-command-status]');
    const remove = (label) => status.getByRole('button', { name: label, exact: true }).tap();
    const send = async (text, nativeSlash, index) => {
      await page.locator('.chat-send-btn:visible').tap();
      await page.waitForFunction(() => !document.querySelector('[data-chat-prompt]').value);
      assert.equal(requests.length, index + 1);
      assert.equal(requests[index].text, text);
      assert.equal(requests[index].nativeSlash, nativeSlash);
      assert.equal(await status.isVisible(), false);
    };
    await input.fill('/go');
    assert.equal(await status.isVisible(), false);
    await goal.tap();
    assert.equal(await input.inputValue(), '');
    assert.equal(requests.length, 0);
    assert.equal(await status.locator('code').textContent(), '/goal');
    assert.equal(await status.locator('.badge span').first().textContent(), 'CLI');
    assert.ok((await status.boundingBox()).y < (await input.boundingBox()).y);
    await input.fill('모바일에서 목표를 확인해 주세요.\n\t테스트도 실행해 주세요.');
    await send('/goal 모바일에서 목표를 확인해 주세요. 테스트도 실행해 주세요.', true, 0);
    await input.fill('기존에 작성한 목표 /go');
    await goal.tap();
    assert.equal(await input.inputValue(), '기존에 작성한 목표');
    assert.equal(requests.length, 1);
    await send('/goal 기존에 작성한 목표', true, 1);
    await input.fill('설명에 /goal 예시를 넣어 주세요.');
    assert.equal(await status.isVisible(), false);
    await send('설명에 /goal 예시를 넣어 주세요.', false, 2);
    await input.fill('/goal');
    await input.press('Enter');
    assert.equal(await input.inputValue(), '');
    assert.equal(requests.length, 3);
    await input.fill('pause');
    await send('/goal pause', true, 3);
    await input.fill('/schedule 다음 주 회의');
    assert.equal(await status.locator('code').textContent(), '/schedule');
    assert.equal(await status.locator('.badge span').first().textContent(), 'Hub');
    assert.equal(await input.inputValue(), '다음 주 회의');
    await status.locator('button').tap();
    assert.equal(await status.isVisible(), false);
    assert.equal(await input.inputValue(), '다음 주 회의');
    await input.fill('@compare @claude @codex 이 결과를 비교해 주세요.');
    assert.deepEqual(await status.locator('.badge code').allTextContents(), ['@compare', '@claude', '@codex']);
    assert.equal(await input.inputValue(), '이 결과를 비교해 주세요.');
    await remove('@claude');
    assert.deepEqual(await status.locator('.badge code').allTextContents(), ['@codex']);
    await remove('@codex');
    await page.setViewportSize({ width: 320, height: 740 });
    await input.fill(workspaceCommand + ' 작업 확인');
    await status.waitFor();
    assert.equal(await status.locator('code').textContent(), workspaceCommand);
    const layout = await status.evaluate(el => ({ row: el.clientWidth, scroll: el.scrollWidth }));
    assert.ok(layout.scroll <= layout.row, 'long command stays inside the mobile composer');
    await status.locator('button').tap();
    for (const value of ['/unknown ordinary text', '/goal/results.md', '/home/goal 확인', '"/goal" 경로 열기',
      'D:\\project\\goal.md', './goal', '@claude/path', '@compare @claude @claude 잘못된 비교']) {
      await input.fill(value);
      assert.equal(await status.isVisible(), false, value);
    }
    await input.fill('');
    await input.pressSequentially('/goal/results.md');
    assert.equal(await input.inputValue(), '/goal/results.md');
    assert.equal(await status.isVisible(), false);
    await input.fill('/goal /workspace/results.md 정리');
    assert.deepEqual(await status.locator('.badge code').allTextContents(), ['/goal']);
    assert.equal(await input.inputValue(), '/workspace/results.md 정리');
    await page.reload();
    await status.waitFor();
    assert.equal(await input.inputValue(), '/workspace/results.md 정리');
    failDelivery = true;
    await page.locator('.chat-send-btn:visible').tap();
    await page.getByText(/fixture rejection/).waitFor();
    assert.equal(await status.locator('code').textContent(), '/goal');
    assert.equal(await input.inputValue(), '/workspace/results.md 정리');
    failDelivery = false;
    await page.locator('[data-chat-retry]').tap();
    await status.waitFor({ state: 'hidden' });
    assert.deepEqual(requests.slice(-2).map(request => request.text), Array(2).fill('/goal /workspace/results.md 정리'));
    await page.evaluate(() => {
      window.testDirectRequests = [];
      window.HUB_DIRECT_CLI.streamSidechat = async ({ agent, question }) => {
        window.testDirectRequests.push([agent, question]);
        return { reply: 'fixture reply' };
      };
    });
    await input.fill('@compare @claude @codex 같은 질문');
    await page.locator('.chat-send-btn:visible').tap();
    await page.waitForFunction(() => window.testDirectRequests.length === 2);
    assert.deepEqual(await page.evaluate(() => window.testDirectRequests), [['claude', '같은 질문'], ['codex', '같은 질문']]);
    assert.equal(await status.isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('PASS mobile command badges match native, Hub, and comparison routing and ignore paths');
  } finally { await browser?.close(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
