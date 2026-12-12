'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(app.url);
    await page.waitForFunction(()=>booted);
    for(const status of ['online','delayed','unexpected','unknown','offline','online']){
      const result=await page.evaluate(status=>{
        state.services={usage:{ok:status==='online',state:status,hasLocalServer:true}};
        if(!document.getElementById('srvStatusPop'))toggleServerStatusPopover();
        paintBrandStatus();
        return {
          label:document.getElementById('brandSub').textContent,
          start:!!document.getElementById('btnStartUsageSrv'),
          pop:document.getElementById('srvStatusPop').innerText
        };
      },status);
      assert.equal(result.start,status==='offline');
      assert.equal(result.label.includes('OFF'),status==='offline');
      if(status==='delayed')assert.match(result.pop,/응답 지연/);
      if(status==='online')assert.match(result.pop,/정상 응답/);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS delay, rejection, recovery and restart button');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
