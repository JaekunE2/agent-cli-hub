'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  const keys = [], deviceInputs = [], traces = [];
  const sid = 'aaaaaaaa-bbbb-cccc-dddd-000000000002';
  const chatId = 'chat-00000000-0000-4000-8000-000000000001';
  const chat = { id: chatId, agent: 'codex', account: 'default', cwd: 'D:\\demo', status: 'done',
    title: 'Durable question', messages: [], revision: 0, partial: '',
    prompt: { id: 'codex-question-native', title: 'Which scope?', buttons: [], suggestions: [{ label: 'Only chat', value: 'Only chat' }] } };
  let answered, termStart = 120;
  let uploaded = false;
  const png = fs.readFileSync(path.join(__dirname, '..', 'public', 'icon-claude.png'));
  const app = await fixture({ list: () => [], hidden: () => new Set() }, async (url, req, res) => {
    const send = payload => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(payload));
      return true;
    };
    const body = async () => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    };
    if (url.pathname === '/api/term/send') {
      keys.push(await body());
      return send({ ok: true });
    }
    if (url.pathname === '/api/term/read') return send({ ok:true, id:'2', sessionId:sid, startedAt: termStart, exited: null, lines: ['CLI input ready'] });
    if (url.pathname === '/api/term/send-trace') {
      traces.push(['id','expectedStartedAt','expectedSessionId'].map(k=>url.searchParams.get(k)));
      const steps = ['received','terminal-found','workspace-ok','pty-write','accepted'].map(step=>({step}));
      return send({rows:[{at:Date.now(),steps}]});
    }
    if (url.pathname === '/api/structured-chat' && req.method === 'GET') return send(chat);
    if (url.pathname === '/api/structured-chat' && req.method === 'POST') {
      answered = await body();
      chat.prompt = null;
      return send(chat);
    }
    if (url.pathname === '/api/test-device' && req.method === 'GET') {
      if (!url.searchParams.has('screen')) return send({ devices: [{ id: 'android-1', state: 'device', label: 'Fixture Android' }] });
      assert.equal(req.headers['x-device-session'], 'fixture-device');
      res.setHeader('content-type', 'image/png');
      res.end(png);
      return true;
    }
    if (url.pathname === '/api/test-device') {
      const input = await body();
      if (input.action === 'open') return send({ token: 'fixture-device' });
      if (input.action === 'input') deviceInputs.push(input);
      return send({ ok: true });
    }
    if (url.pathname === '/api/upload') {
      uploaded = true;
      return send({ path: 'D:\\demo\\android-screen.png' });
    }
    return false;
  });
  let browser;
  try {
    browser = await chromium.launch({args:['--disable-gpu']});
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers:'block' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.name));
    page.on('console', msg=>{ if(msg.type()==='error')errors.push(msg.type()); });
    await page.route('**/*',route=>new URL(route.request().url()).origin===app.url?route.continue():route.abort());
    await page.goto(app.url + '/?t=fixture&open=t:2&tab=chat',{waitUntil:'domcontentloaded'});
    const tool = async name => {
      await page.locator('[data-chat-tools]').click();
      const menu=page.locator('[role=menuitem]:visible');
      assert.deepEqual((await menu.allTextContents()).map(v=>v.trim()),
        ['실행 설정','AI 협업','터미널 조작','공용 LLM 위키','더 보기']);
      assert.ok(await menu.evaluateAll(items=>items.every(item=>{
        const r=item.getBoundingClientRect();
        return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight;
      })));
      assert.equal(await page.locator('[data-chat-toc]').count(),0);
      await page.getByText(name, { exact: true }).click();
    };
    await tool('터미널 조작');
    const controls = page.getByRole('dialog', { name: '터미널 조작' });
    await controls.getByText('CLI input ready').waitFor();
    await controls.getByRole('button', { name: 'Enter', exact: true }).click();
    await controls.getByText('터미널에 키를 전달했습니다.').waitFor();
    assert.deepEqual(keys[0].keys, ['enter']);
    assert.equal(keys[0].id, '2');
    assert.equal(keys[0].expectedStartedAt, termStart);
    assert.equal(keys[0].expectedSessionId, sid);
    await controls.getByRole('button',{name:'전송 기록 확인'}).click();
    const trace = page.getByRole('dialog', { name:'전송 기록' });
    const delivery = /Hub 접수 → 터미널 확인 → 작업 폴더 확인 → 터미널 입력 전달 → 요청 처리/;
    await trace.getByText(delivery).waitFor();
    assert.deepEqual(traces,[['2',String(termStart),sid]]);
    await trace.getByRole('button',{name:'입력창에 기록 추가'}).click();
    assert.match(await page.locator('[data-chat-prompt]').inputValue(), delivery);
    await tool('터미널 조작');
    await controls.getByText('CLI input ready').waitFor();
    ++termStart;
    await controls.getByRole('button', { name: 'Enter', exact: true }).click();
    await controls.getByText(/연결된 터미널이 바뀌었습니다/).waitFor();
    assert.equal(await controls.locator('[data-terminal-key]:enabled').count(), 0);
    assert.equal(keys.length, 1);
    await page.keyboard.press('Escape');
    await controls.waitFor({state:'detached'});
    await page.fill('[data-chat-prompt]', '/android');
    await page.locator('[data-chat-prompt]').press('Enter');
    const device = page.getByRole('dialog', { name: 'Android 테스트 기기' });
    await device.getByRole('button', { name: '연결', exact: true }).click();
    const screen = device.getByAltText('Android 화면');
    await screen.waitFor();
    const tapped = page.waitForResponse(res => res.url().includes('/api/test-device') && res.request().method() === 'POST'
      && res.request().postDataJSON().action === 'input');
    await screen.click();
    await tapped;
    assert.ok(deviceInputs.some(row => row.x >= 0 && row.x <= 1 && row.y >= 0 && row.y <= 1));
    assert.equal(await device.evaluate(el => el.scrollWidth > el.clientWidth), false);
    await device.getByRole('button', { name: '현재 화면 첨부' }).click();
    await device.waitFor({ state: 'detached' });
    assert.equal(uploaded, true);
    await page.evaluate(id => select({ kind: 'structured', id }), chatId);
    await page.getByText('Which scope?', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Only chat', exact: true }).click();
    await page.getByText('Which scope?', { exact: true }).waitFor({ state: 'hidden' });
    assert.equal(answered.action, 'answer');
    assert.equal(answered.promptId, 'codex-question-native');
    assert.equal(answered.value, 'Only chat');

    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => select({ kind: 'apps' }));
    const launchDevice = page.getByRole('button', { name: 'Android 테스트 기기', exact: true });
    await launchDevice.focus();
    await page.keyboard.press('Enter');
    await device.getByRole('button', { name: '연결', exact: true }).click();
    await screen.waitFor();
    assert.equal(await device.getByRole('button', { name: '현재 화면 첨부' }).isVisible(), false);
    const backSent = page.waitForResponse(res => res.url().endsWith('/api/test-device') && res.request().method() === 'POST'
      && res.request().postDataJSON().key === 'back');
    await device.getByRole('button', { name: '기기에서 뒤로', exact: true }).click();
    await backSent;
    assert.equal(deviceInputs.at(-1).key, 'back');
    await page.keyboard.press('Escape');
    await device.waitFor({ state: 'detached' });
    assert.equal(await launchDevice.evaluate(el => el === document.activeElement), true);
    assert.equal(await page.locator('#bar').evaluate(el => el.scrollWidth > el.clientWidth), false);

    assert.equal(keys.length,1);
    assert.equal(traces.length,1);
    assert.deepEqual(errors, []);
    console.log('Chat controls, Android attachment and standalone Apps device control passed at mobile widths.');
  } finally { await browser?.close(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
