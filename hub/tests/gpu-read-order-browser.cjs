'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  let resume;
  try{
    const p=await b.newPage();
    p.setDefaultTimeout(5500);
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await p.locator('.chat-scroll').waitFor();
    await p.waitForFunction(()=>!hubReads.size);
    let count=0;
    const started=p.waitForRequest('**/api/gpu');
    const gate=new Promise(done=>resume=done);
    await p.route('**/api/test-write',r=>r.fulfill({json:{ok:true}}));
    await p.route('**/api/gpu',async r=>{
      const sample=++count;
      if(sample===1)await gate;
      await r.fulfill({json:{gpus:[],sample}});
    });
    await p.evaluate(()=>{window.firstRead=refreshGpu()});
    await started;
    await p.evaluate(async()=>{
      await api('/api/test-write',{method:'POST',body:{}});
      await refreshGpu();
    });
    assert.equal(await p.evaluate(()=>state.gpu.sample),2);
    resume();
    await p.evaluate(()=>firstRead);
    assert.equal(await p.evaluate(()=>state.gpu.sample),2);
    console.log('PASS late GPU snapshot cannot roll back a newer sample after a write');
  }finally{resume?.();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
