'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const user=text=>({role:'user',text});
  const reply=text=>({role:'assistant',text});
  const report=reply('[[HUB_PROGRESS|'+'a'.repeat(24)+'|34|[Build] 확인 중]]');
  const tool=reply('⚙ exec sample.js');
  try{
    for(const width of [360,1280]){
      const p=await b.newPage({viewport:{width,height:800},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block'});
      p.setDefaultTimeout(5000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
      const rows=data.messages;
      rows.splice(0,Infinity,user('start'));
      for(const n of [6,8,6,10,6])rows.push(...Array(n).fill(tool),report);
      rows[1]=reply(tool.text+' <i data-fixture>raw</i>\n'+report.text);
      await p.route('**/api/code/file?*',r=>r.fulfill({json:{ok:true}}));
      const navigation={waitUntil:'domcontentloaded',timeout:15000};
      await p.goto(app.url+'/?open=t:2&tab=chat',navigation);
      const host=p.locator('#chatMsgsHost'),groups=host.locator('details.toolgrp');
      const sizes=()=>groups.evaluateAll(all=>all.map(el=>el.querySelectorAll('.toolgrp-body > div').length));
      await groups.first().waitFor();
      assert.deepEqual(await sizes(),[36]);
      assert.match(await groups.locator('summary').innerText(),/36건/);
      const chip=host.locator('[data-tool-jump-path="sample.js"]');
      const summary=groups.locator('summary');
      assert.doesNotMatch(await host.innerText(),/HUB_PROGRESS|sample\.js|명령 36건/);
      assert.ok(!await groups.evaluate(el=>el.open));
      assert.ok(await chip.isHidden());
      if(width<500)await summary.tap();else await summary.press('Enter');
      assert.ok(await chip.isVisible());
      assert.match(await summary.innerText(),/명령 36건/);
      assert.match(await groups.innerText(),/<i data-fixture>raw<\/i>/);
      assert.doesNotMatch(await host.innerText(),/HUB_PROGRESS/);
      assert.equal(await groups.locator('[data-fixture]').count(),0);
      await p.evaluate(()=>{window.HUB_CODE.open=opts=>window.openedToolFile=opts});
      await chip.click();
      await p.waitForFunction(()=>window.openedToolFile);
      assert.deepEqual(await p.evaluate(()=>window.openedToolFile),{cwd:'D:\\demo',path:'sample.js',mode:'files'});
      const more=async(...next)=>{
        rows.push(...next);
        data.rev++;
        await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
      };
      const body=groups.locator('.toolgrp-body');
      const prior=await body.evaluate(el=>{el.focus({preventScroll:true});el.scrollTop=110;window.groupBody=el;return el.scrollTop});
      await more(reply(' '),tool);
      assert.ok(prior>0);
      assert.deepEqual(await body.evaluate(el=>[el.scrollTop,el===document.activeElement,el===window.groupBody]),[prior,true,true]);
      assert.deepEqual(await sizes(),[37]);
      assert.ok(await groups.evaluate(el=>el.open));
      const gi=rows.length;
      await more(reply('done'),tool,user('next'),tool,reply('⚙ [설정] 변경'),tool);
      assert.deepEqual(await sizes(),[37,1,1,1]);
      const change=host.locator('.msg.tool');
      await change.filter({hasText:'⚙ [설정] 변경'}).waitFor({state:'attached'});
      assert.match(await change.innerText(),/⚙ \[설정\] 변경/);
      assert.equal(await host.locator('.assistant[data-gi]').getAttribute('data-gi'),String(gi));
      assert.match(await host.locator('.turn-ux-foot').innerText(),/도구 37건/);
      await p.reload(navigation);
      await groups.first().waitFor();
      assert.deepEqual(await sizes(),[37,1,1,1]);
      assert.equal(await host.locator('details.toolgrp[open],.tg-file-chip:visible').count(),0);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      console.log('PASS SMART tool summaries, details and boundaries',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
