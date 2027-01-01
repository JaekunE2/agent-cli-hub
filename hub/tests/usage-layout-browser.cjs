'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage(), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    await p.evaluate(async()=>{
      const accounts=[92,90,89].map((usedPercent,i)=>({id:`m${i}`,ok:true,provider:i?'Codex':'Claude',label:`sample ${i}`,
        meters:[{name:'5시간',usedPercent},{name:'주간',usedPercent:39}]}));
      const data={available:true,generatedAt:Date.now(),accounts};
      const fail={...accounts[0],ok:false,meters:[]};
      const partial=f=>usageResult({...data,accounts:[f]},data).accounts[0].previous;
      if(!partial(fail)||partial({...fail,label:'other'})) throw Error('account mismatch');
      state.usage=data;
      state.features={...state.features,agy:true};
      state.agyQuota={};
      await select({kind:'usage'});
    });
    for(const width of [320,360,390,560,768,1366]){
      await p.setViewportSize({width,height:745});
      await p.waitForFunction(()=>[...document.querySelectorAll('[data-systab]')].every(b=>
        b.offsetWidth>0 && b.getBoundingClientRect().right<=innerWidth+1 && b.scrollWidth<=b.clientWidth+2));
      assert.equal(await p.locator('[data-systab]:visible').count(),4);
    }
    const click=s=>p.locator(s).click({timeout:2000});
    await click('#uMore');
    await p.getByRole('menuitem',{name:'기존 카드 전체 보기'}).click({timeout:2000});
    assert.equal(await p.locator('[data-usage-card=m0] .usage-window').count(),3);
    await click('#usageAttention');
    assert.equal(await p.locator('[data-usage-card]:visible').count(),2);
    await click('[data-ufilt=tight]');
    assert.equal(await p.locator('[data-usage-card]:visible').count(),2);
    await p.locator('#uSort').selectOption('headroom-asc');
    assert.deepEqual(await p.locator('[data-usage-card]').evaluateAll(a=>a.map(b=>b.dataset.usageCard)),['m0','m1']);
    await click('[data-ufilt=agy]');
    await p.route('**/api/agy/usage',r=>r.fulfill({json:{ok:false,error:'test'}}));
    await click('[data-agy-limit]');
    await p.locator('[data-agy-limit]:has-text("다시 확인")').waitFor({timeout:3000});
    assert.deepEqual(errors,[]);
    console.log('PASS usage thresholds, stale identity, tabs, AGY failure');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
