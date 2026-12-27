'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture=require('./chat-session-fixture');

(async()=>{
  const {app,data}=await fixture();
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    const tool=()=>({role:'assistant',text:'⚙ exec check.py'});
    for (const width of [1542,390]) {
      const p=await browser.newPage({viewport:{width,height:836},isMobile:width<760,hasTouch:width<760});
      p.setDefaultTimeout(6000);
      await p.addInitScript(()=>localStorage.setItem('ach-style','sakuga'));
      const answer={role:'assistant',ts:'2026-12-12T05:07:08Z',text:'Results\n'.repeat(12)};
      data.messages.splice(0,Infinity,...Array.from({length:135},tool),answer,
        {role:'user',text:'Next task',ts:'2026-12-13T05:07:08Z'},...Array.from({length:52},tool));
      let fail=false;
      await p.route('**/api/term/read?*',r=>r.fulfill({json:fail?{ok:false}:
        {ok:true,status:'busy',turnActive:true,lines:[data.line]}}));
      await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      await p.locator('.chat-live-pre').waitFor();
      await p.waitForTimeout(650);
      await p.evaluate(()=>{
        const q=s=>document.querySelector(s),pre=q('.chat-live-pre');
        window.previous=q('[data-gi="135"]');
        window.positions=new Set();
        function sample(){
          positions.add([pre.isConnected,q('.chat-scroll').scrollHeight,pre.getBoundingClientRect().y,q('.msg.user')?.getBoundingClientRect().y].join());
          requestAnimationFrame(sample);
        }
        sample();
      });
      for(let i=1;i<=4;i++){
        data.messages.push(tool());
        fail=i===2;
        if(!fail) data.line='Working '+i;
        data.rev++;
        if(i===4) answer.text=answer.text.replace('Results','Updated');
        await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
        await p.waitForTimeout(100);
        if(i<4) assert.ok(await p.evaluate(()=>previous.isConnected));
        assert.equal(await p.locator('[data-memory-mi]').first().getAttribute('data-memory-mi'),String(66-i));
        assert.match(await p.locator('.turn-ux-meta').first().innerText(),/66/);
        assert.match(await p.locator('.chat-live-pre').innerText(),new RegExp(data.line));
      }
      const positions=await p.evaluate(()=>[...window.positions]);
      assert.equal(positions.length,1,JSON.stringify(positions));
      await p.close();
      console.log('PASS sliding transcript',width,positions);
    }
  } finally {await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
