'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture=require('./chat-progress-fixture.cjs');

(async()=>{
  const browser=await chromium.launch({args:['--disable-gpu']});
  const app=await fixture('ko');
  try {
    const page=await browser.newPage({viewport:{width:320,height:640}});
    await page.addInitScript(()=>localStorage.setItem('ach-session-filter','live'));
    page.setDefaultTimeout(3900);
    let job;
    await page.goto(app.url);
    await page.evaluate(id=>select({kind:'gemini',id}),app.id);
    await page.locator('.smart-switch:visible').waitFor();
    await page.route('**/api/chat-progress*',async route=>{
      if (route.request().method()!=='POST') return route.continue();
      const response=await route.fetch();
      job=app.start();
      for (let i=1;i<=20;i++) job.report(i,'모바일 줄바꿈 검사 · 123456789 abcdefghijklmnopqrstuvwxyz');
      await page.evaluate(id=>ChatProgress.refresh({sessionId:id}),app.id);
      await route.fulfill({response});
    });
    await page.locator('.smart-switch').click();
    await page.locator('.smart-meter[aria-valuenow="20"]').waitFor();
    await page.locator('.chat-progress-host button').press('Enter');
    const log=page.locator('.smart-log');
    const selected=await log.evaluate(el=>{
      el.scrollTop=30;
      const t=el.querySelector('li time');
      const range=new Range();
      range.selectNodeContents(t);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      return [el.scrollTop,String(getSelection()),range.getClientRects().length];
    });
    assert.equal(selected[2],1);
    assert.ok(selected[0]>0);
    job.report(50,'다음 단계');
    await page.locator('.smart-meter[aria-valuenow="50"]').waitFor();
    assert.deepEqual(await log.evaluate(el=>[el.scrollTop,String(getSelection())]),selected.slice(0,2));
    const request=await page.evaluateHandle(()=>({pending:null}));
    await page.route('**/api/chat-progress?*',route=>{
      return page.locator('.smart-meter[aria-valuenow="72"]').waitFor().then(()=>route.abort());
    },{times:1});
    await page.evaluate(obj=>{obj.pending=ChatProgress.refresh();},request);
    job.report(72,'계속');
    await page.evaluate(obj=>obj.pending,request);
    assert.equal(await page.locator('.chat-progress-host').getAttribute('data-status'),'running');
    // Miss a change event, leaving the transport itself connected.
    await page.evaluate(()=>{ window.originalProgressRefresh=ChatProgress.refresh;ChatProgress.refresh=()=>{}; });
    job.report(89,'갱신 복구');
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await page.locator('.smart-meter[aria-valuenow="89"]').waitFor();
    job.report(94,'추가 확인');
    await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    await page.locator('.smart-meter[aria-valuenow="94"]').waitFor();
    job.report(100,'검사 완료');
    await page.evaluate(()=>{ChatProgress.refresh=window.originalProgressRefresh;return ChatProgress.refresh();});
    assert.equal(await page.locator('.chat-progress-host strong').textContent(),'응답 대기 중');
    await page.locator('.smart-meter[aria-valuenow="94"]').waitFor();
    job.state('done',{final:true});
    await page.locator('.smart-meter[aria-valuenow="100"]').waitFor();
    await page.locator('.chat-progress-host button[aria-expanded=true]').first().click();
    const prior=app.start();
    prior.state('running');
    prior.report(18,'이전 요청 설명');
    await page.locator('.smart-note').filter({hasText:'이전 요청 설명'}).waitFor();
    const next=app.start();
    next.state('running');
    await page.locator('.smart-note').filter({hasText:'작업 내용을 확인'}).waitFor();
    assert.doesNotMatch(await page.locator('.smart-note').innerText(),/이전 요청/);
    next.report(10,'새 요청 시작');
    await page.locator('.smart-note').filter({hasText:'새 요청 시작'}).waitFor();
    console.log('PASS SMART · late toggle, history selection, narrow timestamps and stale request');
  } finally { await browser.close(); await app.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
