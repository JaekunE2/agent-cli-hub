'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({viewport:{width:384,height:810},hasTouch:true,isMobile:true});
    p.setDefaultTimeout(6000);
    await require('./ui-catalog/mock.cjs')(p,app.url,'light');
    const startedAt=Date.now()-100000;
    let calls=0,updatedAt=1,percent=50,contextPct=12;
    await p.route('**/api/chat-progress?*',r=>{
      calls++;
      return r.fulfill({json:{key:'demo',currentId:'x',updatedAt,enabled:true,available:true,
        recent:[{requestId:'x',startedAt,percent,status:'running',message:'test',
          history:[{at:startedAt,percent,message:'test'}],activity:{contextPct},
          previousAttempts:[{requestId:'retry',startedAt:startedAt-500,status:'failed',history:[],
            usage:{tokens:contextPct+1}}]},
          {requestId:'past',status:'done',percent:100,startedAt:startedAt-3000,
           endedAt:startedAt-1500,history:[],usage:{tokens:contextPct+2}}]}});
    });
    await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true));
    await p.waitForSelector('.smart-meter[aria-valuenow="50"]');
    await p.tap('.chat-progress-host > button');
    const info=p.locator('.smart-activity');
    await info.getByText(/12%/).waitFor();
    const burst=()=>p.evaluate(()=>{
      for(let i=0;i<20;i++) ChatProgress.refresh({termId:'2'});
    });
    const title=await p.locator('.smart-value').evaluateHandle(e=>e.firstChild);
    const activity=await info.evaluateHandle(e=>e.firstChild);
    calls=0;
    contextPct=35;
    await burst();
    await info.getByText(/35%/).waitFor();
    assert.equal(calls,1);
    assert.ok(await title.evaluate(n=>n.isConnected));
    assert.ok(await activity.evaluate(n=>n.isConnected && n.data.includes('35%')));
    assert.deepEqual(await p.locator('.smart-log').evaluate(el=>[
      el.smartRecent[0].previousAttempts[0].usage.tokens,el.smartRecent[1].usage.tokens
    ]),[36,37]);
    await p.evaluate(()=>{
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    percent=75; // Same timestamp, distinct progress after resuming the tab.
    await burst();
    await p.waitForTimeout(240);
    assert.equal(calls,1);
    await p.evaluate(()=>{
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pageshow'));
    });
    await p.waitForSelector('.smart-meter[aria-valuenow="75"]');
    assert.equal(calls,2);
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
