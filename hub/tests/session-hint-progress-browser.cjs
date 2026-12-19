'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

(async()=>{
  const app=await require('./chat-progress-fixture.cjs')('ko');
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const page=await browser.newPage({viewport:{width:1240,height:880}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>localStorage.setItem('ach-session-filter','live'));
    page.setDefaultTimeout(4500);
    const record={agent:'gemini',sessionId:app.id,title:'리뷰 · 결제 개선',cwd:'D:/work',mtime:Date.now()};
    await page.route('**/api/overview*',r=>r.fulfill({json:{terms:[],consoles:[],live:[],activeApiChats:[record]}}));
    await page.route('**/api/recent*',r=>r.fulfill({json:{sessions:[record]}}));
    await page.goto(app.url+'/#home');
    const set=enabled=>page.evaluate(body=>api('/api/chat-progress',{method:'POST',body}),
      {sessionId:app.id,enabled});
    const item=page.locator('#side [data-key="recent:'+app.id+'"] .srow-open');
    const tip=page.locator('.session-hint');
    const pct=n=>tip.locator('[aria-valuenow="'+n+'"]').waitFor();
    await item.hover();
    await tip.waitFor();
    assert.equal(await tip.locator(':scope > strong').textContent(),record.title);
    assert.equal(await tip.locator('.hint-progress').isVisible(),false);
    await set(true);
    await tip.getByText('다음 요청부터 적용').waitFor();
    const run=app.start();
    run.state('running');
    await tip.getByText('진행률 보고 대기').waitFor();
    run.report(0,'시작');
    await pct(0);
    run.report(68,'분석 <img src=x>');
    await pct(68);
    assert.equal(await tip.locator('img').count(),0);
    run.report(100,'완료');
    await tip.getByText('응답 대기 중').waitFor();
    await pct(68);
    run.state('stopped');
    await tip.getByText('작업 중단').waitFor();
    await pct(68);
    const next=app.start();
    await tip.getByText('요청 전송 중').waitFor();
    assert.equal(await tip.locator('.smart-meter').count(),0);
    next.report(100,'최종 확인');
    next.state('done',{final:true});
    await pct(100);
    await set(false);
    await tip.locator('.hint-progress').waitFor({state:'hidden'});
    assert.equal(await tip.locator('.smart-meter').count(),0);
    await page.keyboard.press('Escape');
    assert.equal(await tip.count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS session hover tracks only the current SMART request over SSE');
  } finally { await browser.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
