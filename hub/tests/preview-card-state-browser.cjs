'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(4500);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/overview*',r=>r.fulfill({json:{
      terms:[{id:'7',title:'test',agent:'codex',status:'busy',startedAt:1000,exited:null}],
      consoles:[{id:7,pids:[7],visible:true}],
      live:[{pid:7,sessionId:'one',agent:'codex',status:'idle'}]
    }}));
    let count=0;
    await p.route('**/api/console/read?*',r=>r.fulfill({json:{ok:true,lines:['out '+(++count)]}}));
    await p.goto(app.url);
    await p.waitForFunction(()=>booted&&state.consoles?.length);
    await p.evaluate(()=>{state.termsView='cards';select({kind:'terms'})});
    await p.locator('#scr-7').filter({hasText:'out 1'}).waitFor({state:'attached'});
    await p.locator('[data-term="7"] .mini-output').filter({hasText:'test terminal'}).waitFor();
    const stable=await p.evaluate(()=>{
      const el=document.querySelector('#scr-7'),card=el.closest('.card');
      const ws=minis[0].ws;
      card.querySelector('.t').focus({preventScroll:true});
      state.live[0].status='busy';
      paintTermsBody();
      return [el.isConnected,el.textContent,card.contains(document.activeElement),
        minis[0]?.ws===ws,card.querySelector('.badge.warn')?.textContent];
    });
    assert.deepEqual(stable,[true,'out 1',true,true,'실행 중']);
    const stableHeader=await p.evaluate(()=>{
      const first=document.querySelector('.terms-mobile-filter');
      first.focus({preventScroll:true});
      paintTermsBody();
      return [first.isConnected,document.activeElement===first,document.querySelector('.terms-mobile-filter').options.length];
    });
    assert.deepEqual(stableHeader,[true,true,6]);
    const hide=value=>p.evaluate(value=>{
      Object.defineProperty(document,'hidden',{value,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
    },value);
    await hide(true);
    await p.waitForTimeout(2200);
    assert.equal(count,1);
    await hide(false);
    await p.waitForFunction(()=>document.querySelector('#scr-7')?.textContent==='out 2');
    assert.ok(await p.evaluate(()=>{
      const old=activeTerminalsKey();
      state.live[0].sessionId='two';
      paintTermsBody();
      return old!==activeTerminalsKey()&&!document.querySelector('#scr-7').textContent.includes('out 2');
    }));
    assert.deepEqual(errors,[]);
    console.log('PASS mixed previews, focus, visibility and identity');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
