'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./chat-session-fixture');

(async()=>{
 const {app} = await fixture();
 const b = await chromium.launch({args:['--disable-gpu']});
 try {
  const t={id:'2',agent:'codex',title:'Active',cwd:'D:/demo',exited:null,status:'busy',
   startedAt:1000,lastInputAt:Date.now(),sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002'};
  const errors=[];
  const p=await b.newPage({viewport:{width:390,height:750}});
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(8000);
  await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t],live:[],consoles:[]}}));
  await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
  await p.waitForFunction(()=>booted&&prevTermStates.get('2')==='busy');
  const badge=p.locator('#termLiveBadge');
  const poll=()=>p.evaluate(()=>refreshOverview());
  const settle=async()=>{
    await poll();
    await p.waitForFunction(()=>!termPendingDone.has('2'));
  };
  await p.evaluate(()=>{window.notices=[];notifyTerminal=(id,body)=>window.notices.push(body);});
  t.status='idle';
  await poll();
  await p.waitForFunction(()=>termPendingDone.has('2'));
  t.turnEndedAt=Date.now();
  await poll();
  t.turnAborted=true;
  await poll();
  await settle();
  assert.equal(await badge.innerText(),'작업 중단');
  // Mobile defers session rows while the sidebar is closed.
  await p.evaluate(()=>setSidebarOpen(true));
  assert.equal(await p.locator('#side [data-key="term:2"] .stopped').count(),1);
  await p.evaluate(()=>setSidebarOpen(false));
  assert.ok(await p.evaluate(()=>!state.justDoneTerms.has('2')&&notices.length===1&&notices[0].includes('중단')));
  t.status='busy';t.lastInputAt=Date.now();
  await poll();
  await p.evaluate(()=>select({kind:'home'}));
  t.status='idle';
  t.turnStoppedAt=Date.now();
  await poll();
  await settle();
  assert.equal(await p.locator('#hubDoneBanner.show').count(),0);
  await p.evaluate(()=>setSidebarOpen(true));
  assert.equal(await p.locator('#side .srow-tag.done').count(),0);
  await p.evaluate(()=>setSidebarOpen(false));
  assert.ok(await p.evaluate(()=>!state.unreadTerms.has('2')&&notices.length===2&&notices[1].includes('중단')));
  await p.setViewportSize({width:1366,height:800});
  delete t.turnStoppedAt;
  t.lastInputAt=Date.now();t.status='busy';
  await poll();
  t.status='idle';
  await poll();
  await settle();
  assert.ok(await p.evaluate(()=>notices.length===3&&notices[2].includes('완료')&&state.justDoneTerms.has('2')));
  delete t.turnAborted;
  t.turnEndedAt=Date.now();
  await settle();
  assert.equal(await p.evaluate(()=>notices.length),3);
  assert.deepEqual(errors,[]);
  await require('./chat-stop-check')(b,app);
  console.log('PASS stopped turn, late abort, background, normal completion on next input');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
