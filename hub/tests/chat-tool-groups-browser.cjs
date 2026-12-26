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
      const p=await b.newPage({viewport:{width,height:800},isMobile:width<500,hasTouch:width<500});
      p.setDefaultTimeout(5000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      const rows=data.messages;
      rows.splice(0,Infinity,user('start'));
      for(const n of [6,8,6,10,6])rows.push(...Array(n).fill(tool),report);
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const host=p.locator('#chatMsgsHost'),groups=host.locator('details.toolgrp');
      const sizes=()=>groups.evaluateAll(all=>all.map(el=>el.querySelectorAll('.toolgrp-body > div').length));
      await groups.first().waitFor();
      assert.deepEqual(await sizes(),[36]);
      assert.match(await groups.locator('summary').innerText(),/36건/);
      assert.doesNotMatch(await host.innerText(),/HUB_PROGRESS/);
      await groups.locator('summary').click();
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
      assert.equal(await host.locator('.assistant[data-gi]').getAttribute('data-gi'),String(gi));
      assert.match(await host.locator('.turn-ux-foot').innerText(),/도구 37건/);
      await p.reload();
      await groups.first().waitFor();
      assert.deepEqual(await sizes(),[37,1,1,1]);
      assert.deepEqual(errors,[]);
      console.log('PASS SMART tool summaries, details and boundaries',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
