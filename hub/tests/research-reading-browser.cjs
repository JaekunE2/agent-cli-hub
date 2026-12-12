'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');
(async()=>{
  const lines = Array.from({length:20}, (_,i)=>'line '+i+' '+'message '.repeat(22));
  const detail = {name:'테스트 연구'.repeat(8),slug:'demo',phase:'P5_experiment',status:'running',outputs:[],
    plan:'## P5 실험\n기준선',inbox:'## 2026. 12. 1. 13:00:00 · 사용자 (read)\n첫 지시\n## 오늘 · 사용자 (unread)\n두 번째 지시'};
  const hub = await fixture({list:()=>[],hidden:()=>new Set()}, async (url,req,res)=>{
    if (!url.pathname.startsWith('/api/research')) return false;
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(req.method==='POST'?{error:'거부'}:url.pathname.endsWith('/detail')?detail:{projects:[detail]}));
    return true;
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [320,360,390,768,1200]){
      detail.harnessLog=lines.join('\n');
      const p=await browser.newPage({viewport:{width,height:640}});
      p.setDefaultTimeout(4000);
      await p.goto(hub.url);
      await p.evaluate(()=>select({kind:'research',id:'demo'}));
      const tab=k=>p.click('.research-tabs [data-rtab='+k+']');
      await p.fill('#rMsg','연구 초안');
      await tab('settings');
      const desc=p.locator('.r-goal .ums');
      await desc.waitFor();
      assert.ok((await desc.boundingBox()).height<66);
      for(const key of ['#rGoal','#rGoalSave','[data-ract=more]']){
        const b=await p.locator(key).boundingBox();
        assert.ok(b.x>=0 && b.x+b.width<=width && b.width>30, key + JSON.stringify(b));
      }
      await p.click('summary:has-text("보낸 메시지")');
      assert.equal(await p.locator('.r-msg-record').count(),2);
      if(width===320) {
        const [long,part,empty]=await p.evaluate(()=>[
          researchInbox('연구 지시 <img>\n'.repeat(40)),
          researchInbox('이전 글\n## 오늘 · 사용자 (read)\n다음 글'),
          researchInbox('# 사용자 → 디렉터 메시지\n\n대시보드에서 보낸 메시지가 제목 줄 끝에 안내')
        ]);
        assert.match(long,/확인 상태 알 수 없음/);
        assert.ok(!long.includes('<img>')&&!long.includes('메시지 · 0'));
        assert.ok(part.indexOf('다음 글') < part.indexOf('이전 글'));
        assert.match(empty,/보낸 메시지 · 0/);
      }
      await tab('activity');
      await p.click('[data-ract-sub=log]');
      await p.locator('.r-log').waitFor();
      await p.evaluate(()=>document.querySelector('.r-log').scrollTop=37);
      assert.equal(await p.locator('.r-log').evaluate(el=>el.scrollTop),37);
      detail.harnessLog+='\nnew';
      await p.evaluate(()=>paintResearch(true));
      assert.equal(await p.locator('.r-log').evaluate(el=>el.scrollTop),37);
      await tab('overview');
      await p.locator('#rMsg').waitFor();
      assert.equal(await p.inputValue('#rMsg'),'연구 초안');
      await p.click('[data-ract=send]');
      await p.locator('[data-ract=send]:enabled').waitFor();
      assert.equal(await p.inputValue('#rMsg'),'연구 초안');
      await p.click('.rstep.cur');
      await p.locator('#rArticle').waitFor();
      assert.equal(await p.locator('#rSections select').inputValue(),'0');
      console.log('PASS research', width);
      await p.close();
    }
  } finally {await browser.close();await hub.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
