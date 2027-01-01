'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [390,1280]){
      const p=await b.newPage({viewport:{width,height:800},isMobile:width<600,hasTouch:width<600});
      p.setDefaultTimeout(5000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(()=>{
        window.HUB_RELAY=true;
        const fetch=window.fetch;
        window.fetch=(url,opts)=>{
          if(String(url).startsWith('/api/transcript?id=prior&')){
            window.reads=(window.reads||0)+1;
            window.signal=opts.signal;
          }
          return fetch(url,opts);
        };
      });
      let release,releasePage;
      const index=new Promise(r=>release=r),page=new Promise(r=>releasePage=r);
      const item={sessionId:'prior',title:'기록',agent:'cursor'};
      await p.route('**/api/recent?*',async r=>{await index;await r.fulfill({json:{sessions:[item]}})});
      await p.route('**/api/transcript?id=prior&*',async r=>{
        if(width>600)await page;
        await r.fulfill({json:{title:'기록',agent:'cursor',messages:[{role:'user',text:'이전 기록 본문'}],total:1}});
      });
      await p.goto(app.url+'/#recent:prior:chat');
      await p.waitForFunction(()=>window.reads===1);
      const field=p.locator('[data-chat-prompt]:visible').first();
      if(width<600){
        await p.locator('#chatMsgsHost').filter({hasText:'이전 기록 본문'}).waitFor();
        await field.fill('내 초안');
        release();
        await p.waitForFunction(()=>state.recent.length===1);
        assert.equal(await field.inputValue(),'내 초안');
        assert.ok(!await p.evaluate(()=>localStorage['ach-last-sel'].includes('이전 기록 본문')));
      }else{
        release();
        await field.waitFor();
        await p.evaluate(()=>select({kind:'term',id:'2'},'chat'));
        await p.waitForFunction(()=>window.signal.aborted);
        releasePage();
        await p.locator('.turn-ux-foot[data-turn-gi="13"]:has-text("도구 12건")').first().waitFor();
        assert.ok(!(await p.locator('#chatMsgsHost').innerText()).includes('이전 기록 본문'));
      }
      assert.equal(await p.evaluate(()=>reads),1);
      assert.deepEqual(errors,[]);
      console.log('PASS first page, delayed index and switch',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
