'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=require('./browser-fixture');
(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:760},serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    const terms=['1','2','3'].map(id=>({id,agent:'codex',title:'검토 '+id,sessionId:'test'+id,
      status:'busy',exited:null,startedAt:1,lastInputAt:1000}));
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms}}));
    p.setDefaultTimeout(9000);
    await p.goto(app.url+'/?open=appearance');
    await p.waitForFunction(()=>booted&&state.terms.length===3);
    await p.evaluate(()=>window.openMiniHub());
    const f=p.frameLocator('iframe[title="미니 허브"]');
    await f.locator('#title').fill('편집 중');
    const card=f.locator('#notice');
    await f.locator('#settings').click();
    const sounds=f.locator('#sounds select');
    assert.equal(await sounds.count(),3);
    await f.locator('#sounds').evaluate(node=>{
      const win=node.ownerDocument.defaultView;
      win.AudioContext=class{constructor(){win.sampled=true;this.state='running'}
        createOscillator(){return {frequency:{},connect:()=>({connect(){}}),start(){},stop(){}}}
        createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}}}};
    });
    await sounds.first().selectOption('info');
    assert(await f.locator('#sounds').evaluate(node=>node.ownerDocument.defaultView.sampled));
    assert.equal(await sounds.nth(1).inputValue(),'');
    await f.locator('#notes').click();
    const update=()=>p.evaluate(()=>refreshOverview());
    Object.assign(terms[0],{status:'idle',turnEndedAt:2000});
    await update();
    Object.assign(terms[0],{lastInputAt:3000,queuedChatCount:1});
    await update();
    await p.waitForTimeout(3800);
    assert.equal(await card.isVisible(),false);
    for(const t of terms.slice(0,2))Object.assign(t,{status:'idle',turnEndedAt:68000,queuedChatCount:0});
    await update();
    await f.locator('#noticeCount').filter({hasText:'다음 1건'}).waitFor();
    assert.equal(await f.locator('#noticeTitle').textContent(),'검토 1');
    assert.match(await f.locator('#noticeDetail').textContent(),/1분 5초/);
    await f.locator('#noticeTitle').filter({hasText:'검토 2'}).waitFor();
    assert.equal(await f.locator('#noticeCount').textContent(),'');
    await f.locator('#noticeClose').click();
    await card.waitFor({state:'hidden'});
    assert.equal(await f.locator('#title').inputValue(),'편집 중');
    assert(await p.evaluate(()=>state.unreadTerms.has('2')));
    Object.assign(terms[2],{responseKind:'approval',needsInput:true});
    await update();
    await f.locator('#noticeType').filter({hasText:'승인 대기'}).waitFor();
    await f.locator('#noticeClose').click();
    Object.assign(terms[2],{responseKind:null,needsInput:false,status:'idle',directOutcome:'failed',turnEndedAt:71000});
    await update();
    await f.locator('#noticeType').filter({hasText:'작업 오류'}).waitFor();
    await f.locator('#noticeResult').click();
    await p.waitForFunction(()=>state.sel.kind==='term'&&String(state.sel.id)==='3');
    assert.deepEqual(errors,[]);
    console.log('PASS follow-up, queue, 5s advance, unread, approval, failure, session link');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
