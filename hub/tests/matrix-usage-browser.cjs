'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:1366,height:900}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(7500);
    await p.route('**/api/codex/tokens?week',r=>r.fulfill({json:{groups:[]}}));
    await p.goto(app.url+'/#home');
    await p.waitForSelector('.h-hero');
    await p.evaluate(()=>{
      applyTheme('matrix');
      state.usage={available:true,accounts:[['c',80],['b',5],['a',null]].map(([id,usedPercent])=>({
        id,provider:'ChatGPT',label:id,ok:true,meters:[{name:'주간',usedPercent}]
      }))};
      state.agySwapAccounts=[];
      state.agyQuota={};
      select({kind:'usage'});
    });
    const order=()=>p.locator('.uring-item[data-usage-card]').evaluateAll(rows=>rows.map(r=>r.dataset.usageCard));
    assert.deepEqual(await order(),['b','c','a']);
    await p.selectOption('#uSort','headroom-asc');
    assert.deepEqual(await order(),['c','b','a']);
    await p.selectOption('#uSort','name');
    assert.deepEqual(await order(),['a','b','c']);
    const group=p.locator('.uring-grp[data-provider=cursor]');
    await group.scrollIntoViewIfNeeded();
    // Hold the first frame so the down/up race is repeatable on fast machines.
    await group.evaluate(el=>{
      applyNavEffect('full');
      hubVfx.setLevel('vivid');
      hubMotion.setMotion('standard');
      const body=el.closest('.sys-body');
      hubMotion.enterView(body,-1,true,{dir:-1});
      const entry=body.getAnimations().find(a=>a.id==='hub-view-enter');
      entry.pause();
      entry.currentTime=0;
    });
    await p.mouse.move(...await group.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return [r.left+6,r.top+6];
    }));
    await p.mouse.down();
    assert.ok(await group.evaluate(async el=>{
      await refreshCodexTokenCards();
      return el.isConnected;
    }));
    await p.mouse.up();
    assert.ok(await group.locator('[data-usage-connect]').isVisible());
    await p.evaluate(()=>paintUsage());
    assert.ok(await group.locator('[data-usage-connect]').isVisible());
    assert.deepEqual(errors,[]);
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
