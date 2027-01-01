'use strict';
const assert=require('node:assert/strict');
(async()=>{
const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
const browser=await require('playwright').chromium.launch({args:['--disable-gpu']});
try{
const p=await browser.newPage({viewport:{width:390,height:820},hasTouch:true,isMobile:true});
p.setDefaultTimeout(5500);
await require('./ui-catalog/mock.cjs')(p,app.url,'light');
// Let background refreshes see the same four sessions as the filter under test.
const at=Date.now()-2*864e5;
const terms=[1,2,3,4].map(i=>({id:'m'+i,agent:'codex',sessionId:'s'+i,pid:8888+i,
    label:'기능 개선 · 모바일 대화 목록 '+i,
    cwd:'D:/demo',startedAt:at,lastInputAt:at,lastOutputAt:at,exited:i===3?0:null,
    status:i===4?'busy':'idle',hibernation:i===3,subagents:i===4?{running:3}:null,
    branch:i===2?null:{isBranch:true,childCount:1}}));
const sessionGroups={groups:[{id:'a',name:'Agent Cli Hub'}],assignments:{'sid:s1':'a','sid:s2':'a','sid:s3':'a','sid:s4':'a'}};
await p.route('**/api/overview*',r=>r.fulfill({json:{terms,sessionGroups,features:{hibernation:true},live:[],consoles:[]}}));
await p.evaluate(async()=>{
  await refreshOverview();
  select({kind:'terms'},null,true);
  state.recentFilter='';
  renderSide();setSidebarOpen(true);
});
await p.waitForTimeout(650);
const row=p.locator('.side-history [data-key="term:m1"]');
await row.scrollIntoViewIfNeeded();
assert.equal(await p.locator('[data-sgrp-id=a] .srow').count(),4);
assert.equal(await row.locator('[data-term-hibernate]').isVisible(),false);
assert.match(await row.innerText(),/유휴/);
assert.match(await p.locator('[data-key="term:m3"] .srow-s').innerText(),/절전/);
const rows=p.locator('.sgrp-body .srow');
for(const width of [320,360,390,430,760]){
  await p.setViewportSize({width,height:820});
  await p.evaluate(on=>applyTheme(on?'dark':'light'),width===360);
  await row.scrollIntoViewIfNeeded();
  await p.waitForTimeout(260);
  const errors=await rows.evaluateAll(els=>els.flatMap(el=>{
    const rect=n=>n.getBoundingClientRect();
    const r=s=>rect(el.querySelector(s));
    const text=r('.srow-t'), start=r('.ag-ico').right,end=r('.srow-end').left;
    const info=[...el.querySelector('.srow-s').children].map(rect).filter(b=>b.width);
    const first=rect(el.parentElement.querySelector('.srow-t')).left;
    return !(Math.abs(text.left-first)<1 && text.width>70 && text.left>=start && text.right<=end+1 &&
      info.every(b=>b.left>=text.left-1 && b.right<=end+1 && b.top>=text.bottom-1)
      && r('[data-side-actions]').right<=rect(el.closest('#sidebar')).right+1) ? [el.dataset.key] : [];
  }));
  assert.deepEqual(errors,[],String(width));
  console.log('PASS',width);
}
await row.locator('[data-side-actions]').tap();
const menu=p.locator('.more-menu');
await menu.waitFor();
assert.match(await menu.innerText(),/세션 절전/);
assert.match(await menu.innerText(),/세션 종료/);
await menu.getByText(/그룹 지정/).tap();
await p.locator('.more-menu').getByText(/Agent Cli Hub/).first().waitFor();
}finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
