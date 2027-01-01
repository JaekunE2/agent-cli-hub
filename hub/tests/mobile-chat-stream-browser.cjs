'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture=require('./chat-session-fixture');

(async()=>{
  const {app,data}=await fixture();
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [320,390]){
      const page=await browser.newPage({viewport:{width,height:830},isMobile:true,hasTouch:true,serviceWorkers:'block'});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.name));
      page.on('console',m=>{if(m.type()==='error')errors.push(m.type())});
      await page.route('**/*',r=>new URL(r.request().url()).origin===app.url?r.continue():r.abort());
      page.setDefaultTimeout(6000);
      let busy=true, line='Working';
      await page.route(app.url+'/api/term/read?*',r=>r.fulfill({json:{
        ok:true,turnActive:busy,status:busy?'busy':'idle',lines:[line],
      }}));
      await page.goto(app.url+'/?t=fixture&open=t:2&tab=chat',{waitUntil:'domcontentloaded',timeout:15000});
      const feed=page.locator('.chat-scroll');
      await page.locator('.chat-live-pre').waitFor();
      await page.waitForTimeout(500);
      const position=()=>feed.evaluate(async el=>{
        await el._triggerPoll();
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const top=s=>document.querySelector(s).getBoundingClientRect().y;
        return [el.scrollTop,top('#chatMsgsHost .msg.assistant .msg-bubble'),top('[data-chat-prompt]')];
      });
      const before=await position();
      // A long first message grows from its estimated height after streaming begins.
      assert.ok(await feed.evaluate(el=>el.scrollHeight-el.scrollTop-el.clientHeight<=2),
        'opening a live conversation must show its newest message');
      const reply={role:'assistant',text:'작업 중'};
      data.messages.push(reply);
      for(let i=0;i<5;i++){
        line='Working '+i;
        reply.text+=' 답변 생성 중'.repeat(7);
        data.rev++;
        assert.deepEqual(await position(),before);
        assert.equal(await feed.locator('.hub-msg-enter').count(),0);
        assert.match(await page.locator('.chat-live-pre').innerText(),new RegExp(line));
      }
      assert.ok((await feed.innerText()).includes(reply.text));
      if(width===320) await feed.evaluate(el=>{el.scrollTop-=180;});
      const reading=await position();
      busy=false;
      Object.assign(reply,{codexTurnId:'done',ts:new Date().toISOString()});
      data.rev++;
      const end=await position();
      assert.equal(await page.locator('.chat-live-pre').count(),0);
      if(width===320) assert.deepEqual(end,reading);
      else assert.ok(await feed.evaluate(el=>el.scrollHeight-el.scrollTop-el.clientHeight<=2));
      data.messages.pop();
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS mobile streaming',width);
    }
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
