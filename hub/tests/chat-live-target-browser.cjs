'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:390,height:795},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(6500);
    const writes=[],errors=[];
    const session='aaaaaaaa-bbbb-cccc-dddd-000000000002';
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/term/send',async r=>{
      const d=r.request().postDataJSON();
      writes.push(d);
      if(d.keys?.includes('down')){
        await p.evaluate(()=>state.terms.find(t=>t.id==='2').sessionId='new');
      }
      return r.fulfill({json:{ok:true}});
    });
    const url=app.url+'/?open=t:2&tab=chat';
    await p.goto(url);
    const stop=p.locator('[data-live-stop]').first();
    await stop.waitFor();
    await stop.evaluate(btn=>btn.onclick());
    await stop.evaluate(btn=>{
      state.terms.find(t=>t.id==='2').startedAt++;
      return btn.onclick();
    });
    await p.route('**/api/term/read*',r=>r.fulfill({json:{ok:true,turnActive:true,status:'busy',
      lines:['Question: Select','> 1. Yes','  2. Other','Enter to select']}}));
    await p.reload();
    await p.locator('[data-prompt-idx="1"]').click();
    await p.locator('[data-prompt-write-in]').fill('my reply');
    await p.locator('[data-prompt-write-send]').click();
    await p.waitForTimeout(400);
    assert.deepEqual(writes.map(w=>w.keys),[['esc'],['down','enter']]);
    for(const d of writes){
      assert.equal(d.id,'2');
      assert.equal(d.expectedStartedAt,1000);
      assert.equal(d.expectedSessionId,session);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS live commands follow the original session');
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
