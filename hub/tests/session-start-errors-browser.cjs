'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const status of [503,404,401,403]){
      const p=await b.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
      p.setDefaultTimeout(4500);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      let calls=0;
      await p.route('**/api/transcript?*',r=>{
        if(++calls>1)return r.fallback();
        return r.fulfill({status,json:{hidden:status===404,error:'unavailable'}});
      });
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const chat=p.locator('#chatMsgsHost');
      const button=chat.locator('[data-retry-transcript]');
      if(status===503){
        await Promise.race([chat.locator('.turn-ux-foot[data-turn-gi="13"]:has-text("도구 12건")').first().waitFor(),button.waitFor()]);
        assert.equal(await button.count(),0);
        assert.equal(calls,2);
      }else{
        if(status===404){
          await chat.getByText('unavailable',{exact:true}).waitFor();
          assert.equal(await button.count(),0);
        }else await button.waitFor();
        assert.equal(calls,1);
      }
      assert.deepEqual(errors,[]);
      console.log('PASS opening transcript HTTP',status);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
