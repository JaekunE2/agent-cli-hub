'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const browser = await chromium.launch({args:['--disable-gpu']});
  const app = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    if(url.pathname!=='/api/overview') return false;
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({terms:[{id:'1',claude:true,agent:'claude',title:'Test',sessionId:'fixture',startedAt:42,exited:null}],consoles:[],live:[]}));
    return true;
  });
  try {
    const page = await browser.newPage({ serviceWorkers:'block',viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(5200);
    await page.route('**/*',r=>new URL(r.request().url()).origin===app.url?r.continue():r.abort());
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
    const calls = [], errors = [], candidates = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if(m.type()==='error')errors.push(m.text().split('?')[0]); });
    page.on('request', r => { if(new URL(r.url()).pathname==='/api/term/send')errors.push('Unexpected CLI input'); });
    let response = { ok: false, error: '테스트: 여유 계정 없음' };
    // All mutations are intercepted; real sessions are never switched by this test.
    await page.route('**/api/switch', async route => {
      calls.push(route.request().postDataJSON());
      await new Promise(resolve => setTimeout(resolve, 250));
      await route.fulfill({ json: response });
    });
    await page.route('**/api/switch/candidates?*', route => {
      candidates.push(Object.fromEntries(new URL(route.request().url()).searchParams));
      return route.fulfill({ json: {
        sourceAgent: 'claude', candidates: [{ id: 'gpt-test', agent: 'codex', label: 'GPT test', usable: true, current: false, best: false, weekly: 5 }],
      } });
    });
    await page.goto(app.url+'/?t=fixture',{waitUntil:'domcontentloaded',timeout:15000});
    await page.waitForFunction(() => typeof switchRecommended === 'function' && booted && state.terms?.length);
    const id = await page.evaluate(() => {
      const term = state.terms.find(t => t.claude && t.exited === null && t.sessionId);
      select({ kind: 'term', id: term.id }, 'chat'); return term.id;
    });
    const button = page.locator('#btnTermMore');
    assert.equal(await page.locator('[data-session-accounts]').count(), 0);
    // The recommendation helper no longer has a terminal menu entry.
    const recommend = () => button.evaluate((b,termId) => {
      void switchRecommended('fixture',termId,b);
      if(!b.disabled)throw Error('Expected pending recommendation');
    },id);
    await button.waitFor();
    await recommend();
    await page.waitForFunction(() => !document.querySelector('#btnTermMore').disabled);
    await page.getByText(response.error,{exact:true}).waitFor();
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
    await page.evaluate(id=>select({kind:'term',id},'chat'),id);
    for (const mobile of [false,true]) {
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      await button.click();
      await page.getByRole('menuitem',{name:'터미널 종료',exact:true}).waitFor();
      await page.keyboard.press('Escape');
      const prompt = page.locator('[data-chat-prompt]:visible').first();
      await prompt.fill('/switch');
      const option = page.locator('.slash-option:visible').filter({hasText:'현재 세션 계정 · CLI 전환'});
      await option.waitFor();
      if (mobile) await option.click();
      else await prompt.press('Enter');
      const radio = page.locator('#swBody input[name=acc]');
      await radio.waitFor();
      assert.deepEqual(candidates.at(-1),{id:'fixture',term:id});
      assert.equal(await page.locator('#swGo').isDisabled(), true);
      await radio.check();
      assert.equal(await page.locator('#swGo').isEnabled(), true);
      assert.match(await page.locator('#swHint').innerText(),/Claude Code → Codex/);
      assert(await page.locator('#swBody').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      if (!mobile) {
        await page.locator('.drw-foot:has(#swGo) [data-drw-close]').click();
        assert.equal(calls.length,5);
      } else {
        await page.locator('#swCont').uncheck();
        response = {ok:false,error:'합성 전환 실패'};
        await page.locator('#swGo').click();
        await page.getByText(response.error,{exact:true}).waitFor();
        assert(await radio.isChecked());
        assert(await page.locator('#swGo').isEnabled());
        assert.equal(calls[5].account,'gpt-test');
        assert.equal(calls[5].termId,id);
        assert.equal(calls[5].cont,false);
        assert.equal(calls[5].expectedSessionId,'fixture');
        assert.equal(calls[5].expectedStartedAt,42);
        assert.equal(calls[5].requestedAgent,'codex');
        response = {ok:true,term:{id},crossPlatform:true,account:{label:'GPT test'}};
        await page.locator('#swGo').click();
        await page.getByText('GPT test (교차 인계) 계정으로 이어서 실행',{exact:true}).waitFor();
        assert.deepEqual(calls[6],calls[5]);
      }
      await radio.waitFor({state:'hidden'});
    }
    assert.equal(calls.length,7);
    const overflow = await page.locator('.session-actions').evaluate(el => el.getBoundingClientRect().right > innerWidth + 1);
    assert.equal(overflow, false);
    if (process.env.HUB_SCREENSHOT) await page.screenshot({ path: process.env.HUB_SCREENSHOT });
    assert.deepEqual(errors,[]);
    console.log('PASS /switch desktop and mobile selection, cancel, retry, same-agent recommendation payload, busy cancel, duplicate request, success and delivery failure');
  } finally { await browser.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
