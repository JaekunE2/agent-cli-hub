'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  page.setDefaultTimeout(8000);
  await page.waitForFunction(()=>state.terms.length);
  assert.ok(await page.evaluate(async()=>{
    const now=Date.now(),t={id:'qa-finished',agent:'codex',exited:null,status:'idle',
      startedAt:now-1000,sessionId:'fixture',lastInputAt:now-300,smartSubmission:{id:'qa',at:now-300}};
    const call=api;
    try{
      api=async (path,opts)=>path.includes('termId=qa-finished')?{
        enabled:true,currentId:'qa',recent:[{agent:'codex',channel:'terminal',requestId:'qa',startedAt:now-300,endedAt:now,status:'done'}]
      }:call(path,opts);
      if(termStatusMeta(t).completed)return false;
      terminalProgress.update([...state.terms,t]);
      await Promise.resolve();
      if(!termStatusMeta(t).completed||!termStatusMeta({...t,directOutcome:'done'}).completed)return false;
      t.smartSubmission={id:'next',at:now+10};
      return !termStatusMeta(t).completed;
    }finally{api=call}
  }));
  console.log('waiting, done and next request OK');
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>select({kind:'convert'}));
    const check=page.locator('[data-converter-health]');
    await check.waitFor();
    assert.equal(await page.locator('#view .badge').filter({hasText:/Filee CLI|Open Jellykit|JS\/Rust/}).count(),0);
    await check.click();
    await page.locator('[data-converter-health]+output').filter({hasText:/정상|Ready/}).waitFor({timeout:17000});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    console.log(width,'converter health OK');
    await page.evaluate(()=>select({kind:'appearance'}));
    await page.locator('#sgVfx').waitFor({state:'attached'});
    assert.equal(await page.locator('#fxTestBar,.sk-compose-demo,.sk-samples').count(),0);
    {
      await page.route('**/api/term/children?id=qa-close*',r=>r.fulfill({json:{ok:true,protected:true,groups:[{name:'node',count:1}]}}));
      const openTest=()=>page.evaluate(()=>{
        state.terms=state.terms.filter(t=>t.id!=='qa-close');
        state.terms.push({id:'qa-close',status:'idle',agent:'agy',startedAt:1,sessionId:'fixture',exited:null});
        void confirmAndCloseTerm('qa-close');
      });
      await openTest();
      const dlg=page.locator('dialog.hub-confirm[open]');
      await dlg.waitFor();
      assert.ok((await dlg.innerText()).includes('세션을 종료하시겠습니까?'));
      await page.keyboard.press('Escape');
      await dlg.waitFor({state:'detached'});
      let logged=false;
      const mask=async route=>{
        const req=route.request().postDataJSON();
        logged=req.gracefulAgy===true&&req.killChildren===false&&!req.deleteSessionId&&!!req.expectedSessionId;
        await route.fulfill({json:{ok:true}});
      };
      await page.route('**/api/term/close',mask);
      await openTest();
      await Promise.all([page.waitForResponse(r=>r.url().includes('/api/term/close'),{timeout:5000}),dlg.getByRole('button',{name:'세션 종료'}).click()]);
      assert.ok(logged);
      console.log(width,'AGY cancel and mock close OK');
    }
    await page.evaluate(()=>select({kind:'vault',tab:'skills'}));
    await page.locator('[data-v-skill]').first().waitFor({state:'attached'});
    const runner=page.locator('#vCheckRunner');
    await page.waitForFunction(()=>document.querySelector('#vCheckEnvBar .badge')?.textContent.includes('환경 확인 중')===false);
    assert.deepEqual(await runner.locator('option').evaluateAll(o=>o.map(i=>i.value)),['merged','auto','local','cli','api','creator','skillevaluator']);
    assert.equal(await runner.locator('[value=creator]').isDisabled(),await page.locator('#vCheckEnvBar').getByText(/Claude · 공식/).isVisible());
    console.log('NVIDIA ready',await runner.locator('[value=skillevaluator]').isEnabled());
    const cards=page.locator('.v-cli-mini-cnt');
    assert.equal(await cards.count(),3);
    assert.ok((await cards.allTextContents()).every(t=>t.includes('설치 확인')&&!t.includes('스킬 0')));
    const summary=page.locator('#vCheckSettings summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    const form=page.locator('#vCheckForm');
    await form.waitFor();
    await form.locator('[name=cli]').selectOption('codex');
    await form.locator('[name=model]').fill('qa-test');
    await form.locator('[name=instructions]').fill('검사 기준 테스트');
    const lines=form.locator('[name=lines]');
    await lines.fill('0');
    assert.equal(await form.evaluate(f=>f.checkValidity()),false);
    await lines.fill('450');
    assert.ok(await form.evaluate(f=>f.checkValidity()&&document.documentElement.scrollWidth<=innerWidth+1));
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Escape');
    if(width===390){
      let saved=false,preview=false;
      await page.route('**/api/vault/skill-check/config',route=>{
        const b=route.request().postDataJSON();
        saved=b.cli==='codex'&&b.lines===450&&b.model==='qa-test';
        return route.fulfill({json:{ok:true,env:{ok:true,...b,rules:b,clis:{codex:true}}}});
      });
      await page.route('**/api/vault/skill/review',route=>{
        preview=route.request().postDataJSON().preview===true;
        return route.fulfill({json:{target:{agent:'codex'},preview:'fixture',proof:'qa'}});
      });
      await form.locator('button').click();
      const ai=page.locator('[data-ai-review]').first();
      await ai.waitFor({state:'attached'});
      await ai.evaluate(el=>el.closest('details').open=true);
      await ai.click();
      await page.locator('[data-ai-report] button').filter({hasText:'취소'}).click();
      assert.ok(saved&&preview);
      console.log('Save and preview cancel OK (mock)');
    }else await summary.click();
    console.log(width,'settings OK',await cards.allTextContents());
    await page.evaluate(()=>select({kind:'term',id:String(state.terms.find(t=>t.agent==='codex'&&t.cwd?.endsWith('operator')&&t.exited===null)?.id)},'chat',true));
    await page.locator('#bar [data-session-tokens]').waitFor({state:'attached'});
    assert.equal(await page.locator('#bar [data-tab="floorplan"],#bar [data-ux-gpu-chip]').count(),0);
    assert.ok(await page.evaluate(()=>{
      paintSessionTokens({total:1234567,short:'1.2M',today:{total:1000},cacheRead:100});
      const b=document.querySelector('[data-session-tokens]');
      return b.innerText.includes('1.2M')&&!b.innerText.includes('오늘')&&b.title.includes('오늘');
    }));
    if(width===1280)await page.locator('[data-pv-side="floorplan"]').first().waitFor();
    else{
      await page.locator('[data-session-views]').click();
      await page.getByRole('menuitem',{name:'코드 구조',exact:true}).click();
      await page.locator('#standaloneFloorplanHost').waitFor();
    }
    console.log(width,'header OK');
  }
  await require('./local-schedule-delete.cjs')(page);
};
