'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const sid='aaaaaaaa-bbbb-cccc-dddd-000000000002';
  try {
    for(const width of [390,1280]){
      const p=await b.newPage({viewport:{width,height:800},isMobile:width<600,hasTouch:width<600});
      p.setDefaultTimeout(5000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      let release, rows=[{sessionId:sid,agent:'codex',title:'늦게 온 이름'}];
      let gate=new Promise(r=>release=r);
      await p.route('**/api/recent?*',async r=>{
        await gate;
        await r.fulfill({json:{sessions:rows}});
      });
      const seen=p.waitForRequest('**/api/recent?*');
      await p.goto(app.url+'/?open=session:'+sid+'&tab=chat');
      await seen;
      await p.locator('#chatMsgsHost .turn-ux-foot[data-turn-gi="13"]:has-text("도구 12건")').first().waitFor();
      assert.match(await p.locator('[data-history-origin]').textContent(),/Codex/);
      const field=p.locator('[data-chat-prompt]:visible').first();
      await field.fill('초안');
      await field.evaluate(el=>{window.input=el});
      const before=await p.evaluate(()=>viewGen);
      release();
      await p.locator('#bar [data-session-title][title="늦게 온 이름"]').waitFor();
      assert.equal(await field.inputValue(),'초안');
      assert.ok(await field.evaluate(el=>el===input && el===document.activeElement));
      assert.equal(await p.evaluate(()=>viewGen),before);
      rows=[{sessionId:'history-alone',agent:'cursor',title:'연결 종료'}];
      gate=new Promise(r=>release=r);
      await p.goto(app.url+'/?open=session:history-alone&tab=chat');
      await p.locator('#view .session-loading').filter({hasText:'대화 정보'}).waitFor();
      assert.equal(await field.count(),0);
      release();
      await field.waitFor();
      assert.match(await p.locator('[data-history-origin]').textContent(),/Cursor/);
      assert.deepEqual(errors,[]);
      console.log('PASS linked history before the index, late title and draft',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
