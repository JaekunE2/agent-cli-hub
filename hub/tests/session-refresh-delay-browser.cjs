'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:320,height:720},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    await p.addInitScript(()=>{
      window.HUB_RELAY=true;
      window.timeouts=[];
      const signals=new WeakMap(),timeout=AbortSignal.timeout,read=window.fetch;
      AbortSignal.timeout=ms=>{
        const signal=timeout.call(AbortSignal,ms);
        signals.set(signal,ms);
        return signal;
      };
      window.fetch=(path,opts)=>{
        if(String(path).startsWith('/api/overview?groups='))timeouts.push(signals.get(opts.signal));
        return read(path,opts);
      };
    });
    await require('./ui-catalog/mock.cjs')(p,app.url,'light');
    await p.route('**/api/term/read?*',r=>r.fulfill({json:{ok:true,lines:[]}}));
    await p.route('**/api/chat-progress?*',r=>r.fulfill({json:{available:true,enabled:false}}));
    await p.evaluate(()=>select({kind:'term',id:'2'},'chat'));
    await p.locator('.smart-switch:visible').waitFor();
    let release;
    const wait=new Promise(r=>{release=r});
    await p.route('**/api/transcript?*',async r=>{await wait;await r.fallback()});
    await p.evaluate(()=>{
      state.groupSnapshot=state.sessionGroups;
      state.groupRevision='demo';
      window.job=sessionRefresh.run();
    });
    const busy=p.locator('.ptr-pill');
    await p.waitForFunction(()=>timeouts.length);
    assert.equal(await p.evaluate(()=>timeouts[0]),7000);
    await p.locator('.ptr-pill:has-text("채팅 응답 대기")').waitFor();
    assert.equal(await busy.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await p.evaluate(()=>select({kind:'term',id:'1'},'chat'));
    release();
    await p.evaluate(()=>job);
    assert.equal(await busy.getAttribute('aria-hidden'),'true');
    assert.equal(await p.locator('.ptr-pill.complete').count(),0);
    console.log('PASS relay group timeout, slow chat and stale completion');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
