'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  let release;
  try{
    const p=await b.newPage({serviceWorkers:'block',viewport:{width:390,height:820},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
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
    const race=async (slow,fast,read=value)=>{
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
      const before=await read();
      release();
      await p.evaluate(()=>window.slow);
      return [before,await read()];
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
    // A live terminal hint may be newer than the saved record for the next request.
    const status=()=>p.locator('.chat-progress-host').getAttribute('data-status');
    const overlay=(data,status)=>({...data,updatedAt:900,recent:[{...data.recent[0],status}]});
    const waiting=overlay({...row('old',75,112),storeUpdatedAt:112},'waiting');
    const fresh={...row('new',18,113),storeUpdatedAt:113};
    current=waiting;
    await refresh();
    assert.equal(await status(),'waiting');
    assert.deepEqual(await race(fresh,waiting),['75','18']);
    assert.deepEqual(await race(waiting,fresh),['18','18']);
    current=waiting;
    await refresh();
    assert.equal(await value(),'18');
    for(const phase of ['waiting','approval','reconnecting']){
      current=overlay(fresh,phase);
      await refresh();
      assert.equal(await status(),phase);
      assert.deepEqual(await race(current,fresh,status),['running','running']);
      assert.equal(await value(),'18');
    }
    current={available:true,enabled:false,key,updatedAt:0,recent:[]};
    await refresh();
    await p.locator('.chat-progress-host').waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log('PASS SMART orders requests and goal iterations without blocking a reset');
  }finally{release?.();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
