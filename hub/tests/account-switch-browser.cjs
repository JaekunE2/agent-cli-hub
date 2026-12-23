'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const browser = await chromium.launch();
  const app = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    if(url.pathname!=='/api/overview') return false;
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({terms:[{id:'1',claude:true,agent:'claude',title:'Test',sessionId:'fixture',exited:null}],consoles:[],live:[]}));
    return true;
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const calls = [];
    page.on('pageerror', e => console.error('PAGE:', e.message));
    let response = { ok: false, error: '테스트: 여유 계정 없음' };
    // All mutations are intercepted; real sessions are never switched by this test.
    await page.route('**/api/switch', async route => {
      calls.push(route.request().postDataJSON());
      await new Promise(resolve => setTimeout(resolve, 250));
      await route.fulfill({ json: response });
    });
    await page.route('**/api/switch/candidates?*', route => route.fulfill({ json: {
      sourceAgent: 'claude', candidates: [{ id: 'gpt-test', agent: 'codex', label: 'GPT test', usable: true, current: false, best: false, weekly: 5 }],
    } }));
    await page.goto(app.url);
    await page.waitForFunction(() => typeof switchRecommended === 'function' && booted && state.terms?.length);
    const id = await page.evaluate(() => {
      const term = state.terms.find(t => t.claude && t.exited === null && t.sessionId);
      select({ kind: 'term', id: term.id }); return term.id;
    });
    const button = page.locator('#btnTermMore');
    assert.equal(await page.locator('[data-session-accounts]').count(), 0);
    const accountAction = async name => {
      await button.click();
      await page.getByRole('menuitem', { name:'계정 · CLI 전환', exact:true }).click();
      await page.getByRole('menuitem', { name, exact: true }).click();
    };
    const recommend = () => accountAction('추천 계정으로 계속');
    await button.waitFor();
    await recommend();
    await page.waitForFunction(() => !document.querySelector('#btnTermMore').disabled);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].termId, id);
    assert.equal(calls[0].sameAgentOnly, true);
    assert.equal(calls[0].cont, true);
    assert.equal(calls[0].account, 'auto');
    response = { ok: false, busy: true };
    await recommend();
    await page.click('.hub-confirm [value=cancel]');
    await page.waitForFunction(() => !document.querySelector('#btnTermMore').disabled);
    assert.equal(calls.length, 2); // cancellation must not send interrupt=true
    response = { ok: false, error: 'test' };
    await page.evaluate(async () => {
      const b = document.querySelector('#btnTermMore');
      await Promise.all([switchRecommended('double-click-test', '', b), switchRecommended('double-click-test', '', b)]);
    });
    assert.equal(calls.length, 3);
    response = { ok: true, term: { id }, account: { label: '테스트 추천 계정' }, followUpSubmitted: true };
    await recommend();
    await page.getByText('테스트 추천 계정 계정으로 전환하고 작업을 이어갑니다.', { exact: true }).waitFor();
    response = { ok: true, term: { id }, account: { label: '테스트 추천 계정' }, followUpSubmitted: false, deliveryError: '입력 전달 테스트 실패' };
    await recommend();
    await page.getByText(/계정은 전환됐지만 작업 재개 입력은 확인하지 못했습니다/).waitFor();
    await accountAction('계정 선택');
    await page.locator('#swBody input[name=acc]').waitFor();
    assert.equal(await page.locator('#swGo').isDisabled(), true);
    await page.locator('#swBody input[name=acc]').check();
    assert.equal(await page.locator('#swGo').isEnabled(), true);
    await page.locator('[data-drw-close]').first().click();
    await page.setViewportSize({ width: 390, height: 844 });
    await button.click();
    await page.getByRole('menuitem', { name: '계정 · CLI 전환', exact: true }).click();
    await page.getByRole('menuitem', { name: '추천 계정으로 계속', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    const overflow = await page.locator('.session-actions').evaluate(el => el.getBoundingClientRect().right > innerWidth + 1);
    assert.equal(overflow, false);
    if (process.env.HUB_SCREENSHOT) await page.screenshot({ path: process.env.HUB_SCREENSHOT });
    console.log('PASS visible buttons, same-agent continuation payload, busy cancel, duplicate click, success and delivery failure, manual selection, mobile layout');
  } finally { await browser.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
