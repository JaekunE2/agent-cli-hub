'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [320,1366]){
   const p=await b.newPage({viewport:{width,height:780}});
   p.setDefaultTimeout(8000);
   await p.goto(app.url);
   await p.waitForFunction(()=>booted);
   const spans=await p.evaluate(()=>{
    const term={agent:'codex',sessionId:'a',supportsFollowup:true,
      tokenCost:{total:120,input:120,output:0,cacheRead:0,cacheWrite:0,estUsd:0.001}};
    state.terms=[term,term,{...term,agent:'claude',sessionId:'b'}];
    const row={requestId:'x',agent:'codex',channel:'terminal',startedAt:1000,deliveredAt:2000,
      history:[{at:3000,message:'[Build] <img>',percent:20},{at:9000,message:'[Test] 진행',percent:70}],
      status:'done',endedAt:12000,percent:100,waits:[{kind:'approval',start:5000,end:10000}],
      previousAttempts:[{startedAt:100,endedAt:700,reason:'delivery',usage:{tokens:11,usd:null}}],
      activity:{contextPct:37,checks:[{count:3,runMs:1200,waitMs:0,durationMs:900},{failed:true,waitMs:500,runMs:200},{failed:false}]}};
    const host=document.querySelector('#view');
    host.innerHTML='<section class="chat-progress-host"></section>';
    const view=createProgressView(host.firstChild,()=>term);
    view.paint({enabled:true,currentId:'x',recent:[row,{...row,requestId:'y',usage:{tokens:40,usd:null}}]},false);
    host.querySelector('button').click();
    host.querySelector('[data-action=checks]').click();
    return smartTiming(row).map(v=>v[1]);
   });
   assert.deepEqual(spans,[5000,2000,2000,1000,1000]);
   const report=p.locator('[data-smart-report]');
   await report.locator('[data-report="extra"] > summary').click();
   await report.locator('[data-smart-timing] summary').click();
   await report.locator('[data-smart-usage] summary').click();
   const text=await report.innerText();
   for(const re of [/최장 승인 대기 5초/,/codex · 1세션 · 120/,/claude · 1세션/,/40 토큰 · 비용 미확인/,
     /검증 대기 0ms · 명령 실행 1.2초/,/검증 대기 미확인/,/추가 요청 지원/,/컨텍스트 약 37%/,
     /최장 대기 · #2 검증 · 500ms/,/최장 실행 · #1 검증 · 1.2초/,/이전 시도 1 · 전달 실패 · 600ms · 11 토큰/])assert.match(text,re);
   assert.equal(await report.locator('img').count(),0);
   assert.ok(await report.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   console.log('PASS metrics',width);
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
