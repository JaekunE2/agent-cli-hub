'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 const {app}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:390,height:800}});
  const errors=[],key='aaaaaaaa-bbbb-cccc-dddd-000000000002';
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5000);
  const startedAt=Date.now()-1133000;
  const history=Array.from({length:12},(_,i)=>({at:startedAt+i*96000,percent:null,message:'[Test] 검증 중'}));
  const row={requestId:'run',startedAt,agent:'codex',channel:'terminal',status:'running',
    history,percent:null,message:history.at(-1).message,activity:{contextPct:60}};
  const messages=[{role:'user',text:'반복',smartRequestId:'run'},...history.map(({at})=>({role:'assistant',text:'⚙ exec',ts:new Date(at).toISOString()}))];
  await p.route('**/api/transcript?*',r=>r.fulfill({json:{messages,base:0,total:messages.length}}));
  await p.route('**/api/chat-progress?*',r=>r.fulfill({json:{key,currentId:row.requestId,recent:[row],enabled:true,available:true}}));
  await p.addInitScript(()=>Object.assign(localStorage,{'ach-style':'sakuga','ach-theme':'light','ach-vfx':'vivid'}));
  await p.goto(app.url+'/?open=t:2&tab=chat');
  const host=p.locator('.chat-progress-host');
  await host.locator('.smart-tool-chart').waitFor();
  const read=s=>host.locator(s).textContent();
  for(const width of [320,390,1280]){
    await p.setViewportSize({width,height:800});
    assert.equal(await read('strong'),'테스트 진행 중');
    assert.equal(await read('.smart-value'),'보고 12건');
    assert.equal(await read('.smart-context'),'컨텍스트 60%');
    assert.equal(await read('.smart-eta'),'완료 시각 미정');
    assert.ok(await host.locator('.smart-meter').isHidden());
    assert.ok(await host.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  const refresh=()=>p.evaluate(()=>ChatProgress.refresh());
  row.toolCountsVersion=2;
  row.pageActivity={tools:160,bins:[{minute:0,count:160}],activityAt:startedAt};
  await refresh();
  assert.equal(await read('.smart-tool-chart > span:last-child'),'총 160회');
  row.activity.plan={done:1,total:4};
  await refresh();
  await host.locator('.smart-meter[aria-valuenow="25"]').waitFor();
  row.percent=61;
  await refresh();
  await host.locator('.smart-meter[aria-valuenow="61"]').waitFor();
  Object.assign(row,{channel:'goal',iteration:2,percent:null,history:[],activity:{}});
  await refresh();
  assert.equal(await read('.smart-value'),'2회차 · 도구 160회');
  assert.equal(await read('.smart-eta'),'5분 이상 활동 없음');
  row.activityAt=Date.now();
  await refresh();
  assert.equal(await read('.smart-eta'),'완료 시각 미정');
  assert.equal(await host.locator('.smart-meter').getAttribute('aria-valuenow'),null);
  Object.assign(row,{status:'paused',pageActivity:null});
  await refresh();
  assert.equal(await read('.smart-value'),'2회차');
  assert.equal(await read('.smart-eta'),'');
  assert.ok(await host.locator('.smart-meter').isHidden());
  Object.assign(row,{requestId:'next',activityAt:null,startedAt:Date.now(),status:'running',iteration:1,message:''});
  await refresh();
  assert.equal(await read('.smart-value'),'1회차 · 시작 0%');
  assert.equal(await read('.smart-eta'),'완료 시각 미정');
  assert.equal(await host.locator('.smart-meter').getAttribute('aria-valuenow'),'0');
  assert.deepEqual(errors,[]);
  console.log('PASS unknown reports, activity, plan, numeric progress');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
