'use strict';
const assert=require('node:assert/strict');
const run=require('./terminal-phase-fixture.cjs');
(async()=>{
  for(const width of [320,390,1280])await run('codex',async ctx=>{
    const app=require('./chat-runtime-progress.cjs')(ctx);
    const page=await ctx.open(width,p=>p.addInitScript(()=>localStorage.setItem('ach-session-filter','live')));
    await page.setViewportSize({width,height:640});
    page.setDefaultTimeout(3900);
    let job;
    await ctx.show(page,'chat');
    await page.waitForFunction(()=>state.chatEventsOnline?.());
    await page.locator('.smart-switch:visible').waitFor();
    await page.route('**/api/chat-progress*',async route=>{
      if (route.request().method()!=='POST') return route.continue();
      const response=await route.fetch();
      job=app.start();
      for (let i=1;i<=20;i++) job.report(i,'모바일 줄바꿈 검사 · 123456789 abcdefghijklmnopqrstuvwxyz');
      await page.evaluate(id=>ChatProgress.refresh({sessionId:id}),ctx.term.meta.sessionId);
      await route.fulfill({response});
    });
    await page.locator('.smart-switch').click();
    await page.locator('.smart-meter[aria-valuenow="20"]').waitFor();
    await page.locator('.chat-progress-host button[aria-expanded=false]').first().press('Enter');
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
    // Hold a real GET, then fail it after a newer response reached the screen.
    const request=await page.evaluateHandle(()=>{
      const original=window.fetch;
      const {promise,reject}=Promise.withResolvers();
      window.fetch=async(...args)=>{
        if(!String(args[0]).includes('/api/chat-progress?'))return original(...args);
        window.fetch=original;
        await original(...args);
        return promise;
      };
      return {pending:ChatProgress.refresh(),reject};
    });
    job.report(72,'계속');
    await page.locator('.smart-meter[aria-valuenow="72"]').waitFor();
    await page.evaluate(obj=>{obj.reject(Error('late read'));return obj.pending},request);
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
    job.done();
    await page.locator('.smart-meter[aria-valuenow="100"]').waitFor();
    await page.locator('.chat-progress-host button[aria-expanded=true]').first().click();
    const prior=app.start();
    await page.locator('.smart-note').filter({hasText:'작업 내용을 확인'}).waitFor();
    assert.doesNotMatch(await page.locator('.smart-note').innerText(),/검사 완료/);
    prior.report(18,'이전 요청 설명');
    await page.locator('.smart-note').filter({hasText:'이전 요청 설명'}).waitFor();
    const next=app.start();
    await page.locator('.smart-note').filter({hasText:'추가 요청 반영 중 · 진행률 재산정 대기'}).waitFor();
    await page.locator('.smart-meter[aria-valuenow="18"]').waitFor();
    assert.doesNotMatch(await page.locator('.smart-note').innerText(),/이전 요청/);
    next.report(10,'새 요청 시작');
    await page.locator('.smart-note').filter({hasText:'새 요청 시작'}).waitFor();
    console.log('PASS SMART · late toggle, history selection, narrow timestamps and stale request',width);
  });
})().catch(error=>{console.error(error);process.exitCode=1;});
