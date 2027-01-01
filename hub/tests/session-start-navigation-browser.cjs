'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [360,1280]){
      const mobile=width<600;
      const p=await b.newPage({viewport:{width,height:780},isMobile:mobile,hasTouch:mobile});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(5000);
      let release;
      const hold=new Promise(r=>release=r);
      await p.addInitScript(mobile=>{
        window.HUB_RELAY=mobile;
        window.historySignals=[];
        const native=window.fetch;
        window.fetch=(url,opts)=>{
          if(String(url).startsWith('/api/transcript?id=old&'))historySignals.push(opts.signal);
          return native(url,opts);
        };
      },mobile);
      await p.route('**/api/recent?*',async r=>{
        await hold;
        await r.fulfill({json:{sessions:[{sessionId:'old',title:'Old',agent:'codex'}]}});
      });
      await p.route('**/api/transcript?id=old&*',async r=>{
        await hold;
        await r.fulfill({json:{messages:[{role:'user',text:'Old passage'}],agent:'codex'}}).catch(()=>{});
      });
      const start=mobile?'?open=session:old&tab=chat':'#recent:old:chat';
      await p.goto(app.url+'/'+start);
      await p.waitForFunction(()=>historySignals.length);
      await p.evaluate(()=>select({kind:'term',id:'2'},'chat'));
      const chat=p.locator('#chatMsgsHost');
      await chat.locator('.turn-ux-foot[data-turn-gi="13"]:has-text("도구 12건")').first().waitFor();
      await p.waitForFunction(()=>booted && typeof state.chatEventsOnline==='function');
      assert.deepEqual(await p.evaluate(()=>[historySignals.every(s=>s.aborted),location.hash,location.search,
        JSON.parse(localStorage['ach-last-sel']).sel.id]),[true,'#term:2:chat','','2']);
      release();
      await p.waitForFunction(()=>recentSession('old'));
      assert.doesNotMatch(await chat.innerText(),/Old passage/);
      await p.reload();
      await chat.locator('.turn-ux-foot[data-turn-gi="13"]:has-text("도구 12건")').first().waitFor();
      assert.equal(await p.evaluate(()=>state.sel.id),'2');
      assert.deepEqual(errors,[]);
      console.log('PASS leaving a delayed history link and restoring selection',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
