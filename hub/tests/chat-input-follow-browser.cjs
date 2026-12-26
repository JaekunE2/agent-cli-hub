'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,1280]){
      const p=await b.newPage({viewport:{width,height:740},isMobile:width<500,hasTouch:width<500});
      const gate=Promise.withResolvers(),sent=[],errors=[];
      try{
        p.setDefaultTimeout(7000);
        p.on('pageerror',e=>errors.push(e.message));
        await p.route('**/api/term/send',async r=>{
          sent.push(r.request().postDataJSON().text);
          await gate.promise;
          await r.fulfill({json:{ok:true}});
        });
        await p.goto(app.url+'/?open=t:2&tab=chat');
        const input=p.locator('[data-chat-prompt]:visible').first(), sc=p.locator('.chat-scroll');
        await p.locator('.msg-live').waitFor();
        if(width===320)assert.ok(await sc.evaluate(el=>{
          const user=el.querySelector('.msg.user');
          user.classList.remove('hub-msg-enter');
          void user.offsetWidth;
          user.classList.add('hub-msg-enter');
          const animation=user.getAnimations()[0];
          if(!animation)return false;
          animation.pause();
          animation.currentTime=0;
          const fits=el.scrollWidth<=el.clientWidth;
          animation.finish();
          return fits;
        }));
        const pos=()=>sc.evaluate(async el=>{
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          return [Math.round(el.scrollTop),Math.round(el.scrollHeight-el.scrollTop-el.clientHeight)];
        });
        await sc.evaluate(el=>el.scrollTop=el.scrollHeight);
        await pos();
        await input.fill('첫 전송');
        await input.press('Enter');
        await p.locator('.pending-line').waitFor();
        assert.ok((await pos())[1]<=2);
        await sc.evaluate(el=>el.scrollTop=125);
        const y=(await pos())[0];
        await input.fill('후속 전송');
        await input.press('Enter');
        await p.locator('.pending-line').nth(1).waitFor();
        assert.equal((await pos())[0],y);
        const report=await p.evaluate(()=>hubReadPace.diagnosis().measurements.join(' '));
        assert.match(report,/전송 표시 2건/);
        assert.doesNotMatch(report,/첫 전송|후속 전송/);
        gate.resolve();
        await p.waitForFunction(()=>!chatOutboxes.size);
        assert.deepEqual(sent,['첫 전송','후속 전송']);
        assert.deepEqual(errors,[]);
        console.log('PASS follow submitted prompts only at bottom, local timings',width);
      }finally{gate.resolve();await p.close()}
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
