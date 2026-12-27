'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  let release;
  try{
    const p=await b.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    const key='aaaaaaaa-bbbb-cccc-dddd-000000000002';
    const row=(requestId,percent,updatedAt,channel='terminal')=>({
      key,currentId:requestId,updatedAt,available:true,enabled:true,recent:[{
        requestId,channel,agent:'codex',status:'running',startedAt:Date.now()-5000,history:[],message:requestId,
        ...(channel==='goal'?{percent:null,steps:{done:percent,total:100}}:{percent})
      }]
    });
    const first=row('first',75,100), next=row('second',18,101);
    let current=first;
    await p.route('**/api/chat-progress?*',r=>r.fulfill({json:current}));
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const meter=p.locator('.smart-meter');
    const value=()=>meter.getAttribute('aria-valuenow');
    await p.locator('.smart-meter[aria-valuenow="75"]').waitFor();
    const refresh=()=>p.evaluate(()=>ChatProgress.refresh());
    const race=async (slow,fast)=>{
      const delay=new Promise(r=>release=r);
      const sent=p.waitForRequest('**/api/chat-progress?*');
      await p.route('**/api/chat-progress?*',async r=>{
        await delay;
        await r.fulfill({json:slow});
      },{times:1});
      await p.evaluate(()=>{window.slow=ChatProgress.refresh()});
      await sent;
      current=fast;
      await refresh();
      const before=await value();
      release();
      await p.evaluate(()=>window.slow);
      return [before,await value()];
    };
    assert.deepEqual(await race(next,first),['75','18']);
    assert.deepEqual(await race(first,row('third',42,102)),['42','42']);
    current=next;
    await refresh();
    assert.equal(await value(),'42');
    current=row('goal1',25,105,'goal');
    await refresh();
    assert.deepEqual(await race(row('goal2',7,106,'goal'),current),['25','7']);
    current=row('third',42,102);
    await refresh();
    assert.equal(await value(),'42');
    const goal={...row('goal3',8,110,'goal'),storeUpdatedAt:102};
    const manual={...row('fourth',16,111),storeUpdatedAt:111};
    assert.deepEqual(await race(manual,goal),['8','16']);
    current=goal;
    await refresh();
    assert.equal(await value(),'16');
    current={available:true,enabled:false,key,updatedAt:0,recent:[]};
    await refresh();
    await p.locator('.chat-progress-host').waitFor({state:'hidden'});
    console.log('PASS SMART orders requests and goal iterations without blocking a reset');
  }finally{release?.();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
