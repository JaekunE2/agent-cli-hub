'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

async function verify(browser,app,width){
  const mobile=width===390,errors=[],reads=[];
  const p=await browser.newPage({viewport:{width,height:810},isMobile:mobile,hasTouch:mobile});
  try{
    p.setDefaultTimeout(6500);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
    const at=Math.floor(Date.now()/60000)*60000-60000;
    const t={id:'2',title:'QA',agent:'codex',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',
      status:'unknown',observedTurn:'busy',appReady:false,needsInput:false,exited:null,turnActive:false,
      turnStoppedAt:0,turnEndedAt:0,turnAborted:false,startedAt:at,lastInputAt:at+5000,
      lastOutputAt:at+7000,lastActivityAt:at+7000};
    const cases=require('./turn-state-cases.cjs')(at);
    Object.assign(t,cases[0][1]);
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t],live:[],consoles:[]}}));
    await p.route('**/api/term/read?*',r=>r.fulfill({json:{ok:true,...t,lines:[]}}));
    await p.route('**/api/chat-progress?*',r=>{
      const q=new URL(r.request().url()).searchParams;
      if(!q.has('expectedStartedAt'))return r.fulfill({json:{available:false}});
      reads.push(Object.fromEntries(q));
      const currentId='b'.repeat(24);
      const row={requestId:currentId,channel:'terminal',agent:'codex',startedAt:t.smartSubmission.at,status:'running'};
      return r.fulfill({json:{enabled:true,currentId,recent:[row]}});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await p.waitForFunction(()=>booted&&document.querySelector('#termLiveBadge'));
    if(mobile)await p.tap('#btnMenu');
    await require('./turn-state-check.cjs')(p,t,cases);
    assert.ok(reads.length);
    for(const q of reads){
      assert.equal(q.sessionId,t.sessionId);
      assert.equal(q.termId,t.id);
      assert.equal(q.expectedStartedAt,String(at));
      assert.equal(q.startedAt,String(at));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS turn states',width,cases.length,'states and SMART scope');
  }finally{await p.context().close()}
}

(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  data.messages.splice(0,Infinity,{role:'user',text:'QA'});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const width of [1280,390])await verify(b,app,width)}
  finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
