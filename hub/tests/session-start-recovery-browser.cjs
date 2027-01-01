'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for (const width of [390,1280]) {
      const p=await b.newPage({viewport:{width,height:800},isMobile:width<600,hasTouch:width<600});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(5200);
      let mode='offline',writes=0;
      await p.route('**/api/overview*',r=>{
        if(mode==='offline')return r.fulfill({status:503,json:{error:'offline'}});
        if(mode==='empty')return r.fulfill({json:{terms:[]}});
        if(mode==='reused')return r.fulfill({json:{terms:[{id:'2',sessionId:'other',agent:'codex',startedAt:2000,exited:null}]}});
        return r.fallback();
      });
      p.on('request',r=>{if(/\/api\/term\/(new|send)/.test(r.url()))writes++});
      const pending=p.locator('[data-restore-session]');
      const reload=()=>p.evaluate(()=>refreshOverview());
      await p.goto(app.url+'/?open=t:2&tab=chat');
      await pending.waitFor();
      assert.equal(await p.locator('#tin,[data-chat-prompt]').count(),0);
      mode='ready';
      await p.evaluate(()=>window.dispatchEvent(new Event('online')));
      const chat=p.locator('#chatMsgsHost .turn-ux-foot[data-turn-gi="13"]:has-text("도구 12건")');
      await chat.first().waitFor();
      assert.deepEqual(await p.evaluate(()=>[state.sel.id,state.tab]),['2','chat']);
      mode='empty';
      await p.reload();
      await pending.waitFor();
      mode='ready';
      // With no extra event, the startup check must outlive a cached empty snapshot.
      await chat.first().waitFor({timeout:7500});
      assert.equal(await p.evaluate(()=>location.hash),'#term:2:chat');
      mode='reused';
      await p.reload();
      await p.locator('#homeLists').waitFor();
      assert.equal(await p.locator('#chatMsgsHost,#tin').count(),0);
      mode='empty';
      await p.goto(app.url+'/?fresh=1#term:2:chat');
      await pending.locator('button').click();
      mode='ready';
      await reload();
      assert.equal(await p.evaluate(()=>state.sel.kind),'terms');
      assert.equal(writes,0);
      assert.deepEqual(errors,[]);
      console.log('PASS reconnect, deferred list, reused ID and user navigation',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
