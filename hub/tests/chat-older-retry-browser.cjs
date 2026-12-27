'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const rows=Array.from({length:500},(_,i)=>({role:i%4?'assistant':'user',text:'대화 '+i+'\n내용입니다.'.repeat(i%4+1)}));
  data.messages.splice(0,Infinity,...rows);
  try{
    for(const offline of [false,true]){
      const p=await b.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
      p.setDefaultTimeout(8000);
      const limits=[],errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      let failing=true;
      await p.route('**/api/transcript?*',r=>{
        const limit=Number(new URL(r.request().url()).searchParams.get('limit'));
        limits.push(limit);
        return failing&&limit>120?r.fulfill({status:503,json:{error:'일시적 오류'}}):r.fallback();
      });
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const feed=p.locator('.chat-scroll'),older=feed.locator('[data-load-older]');
      await older.waitFor();
      await p.waitForFunction(()=>document.querySelector('.chat-scroll').scrollTop>160);
      if(offline)await p.context().setOffline(true);
      await feed.evaluate(el=>el.scrollTop=0);
      const retry=older.filter({hasText:'다시 시도'});
      await retry.waitFor();
      assert.ok(await retry.isEnabled());
      const offset=()=>feed.locator('[data-gi="380"]').evaluate(el=>
        el.getBoundingClientRect().top-el.closest('.chat-scroll').getBoundingClientRect().top);
      const before=await offset();
      assert.equal(await feed.locator('[data-gi]').count(),120);
      if(!offline){
        const failed=p.waitForResponse(r=>r.status()===503&&r.url().includes('limit=280'));
        await retry.tap();
        await failed;
        await retry.waitFor();
      }
      failing=false;
      if(offline)await p.context().setOffline(false);
      await feed.evaluate(el=>el._triggerPoll());
      await feed.locator('[data-gi="220"]').waitFor({state:'attached'});
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      assert.ok(Math.abs(await offset()-before)<2);
      assert.equal(await feed.locator('[data-gi]').count(),280);
      assert.ok(await older.isEnabled());
      assert.equal(await older.textContent(),'이전 메시지 더 보기');
      assert.equal(Math.max(...limits),280);
      assert.deepEqual(errors,[]);
      await p.close();
    }
    console.log('older history recovers in place after retries and reconnect');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
