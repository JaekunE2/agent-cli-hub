'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./chat-session-fixture');

(async()=>{
  const {app}=await fixture();
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [320,360,390,412]) {
      const page=await browser.newPage({viewport:{width,height:808},isMobile:true,hasTouch:true,deviceScaleFactor:2.625});
      page.setDefaultTimeout(6000);
      await page.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      await page.locator('.chat-live-pre').waitFor();
      await page.evaluate(async()=>{
        await document.fonts.ready;
        const animations=document.querySelector('.chat-scroll').getAnimations({subtree:true});
        await Promise.allSettled(animations.filter(a=>a.effect.getComputedTiming().endTime<1000).map(a=>a.finished));
      });
      const result=await page.evaluate(async()=>{
        const feed=document.querySelector('.chat-scroll');
        const other=state.terms.find(t=>t.id==='1');
        const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const y=sel=>document.querySelector(sel).getBoundingClientRect().top;
        const pos=()=>[y('.chat-scroll'),y('#chatMsgsHost .msg.user .msg-bubble'),y('[data-chat-prompt]'),feed.scrollTop];
        feed.scrollTop=32;
        await frame();
        const initial=pos();
        other.responseKind='approval';
        renderSide();
        await frame();
        const alert=pos();
        const jump=document.getElementById('mobileAttentionJump');
        const visible=jump.offsetWidth>=40 && jump.dataset.count==='1';
        other.responseKind='';
        renderSide();
        await frame();
        const cleared=pos();
        HUB_UX.showSessionDoneBanner({termId:'1',title:'other task'});
        HUB_UX.syncNetStatus(true);
        HUB_UX.syncNetStatus(false);
        await frame();
        const reading=pos().slice(1,3);
        document.querySelector('[data-done-close]').click();
        document.querySelector('#hubNetBar').classList.remove('show');
        await frame();
        const closed=pos();
        const resize=async height=>{
          Object.defineProperty(visualViewport,'height',{configurable:true,value:height});
          visualViewport.dispatchEvent(new Event('resize'));
          await frame();
          return pos();
        };
        const noise=await resize(visualViewport.height-2);
        const keyboard=await resize(440);
        return {initial,alert,visible,cleared,noise,keyboard,reading,closed};
      });
      assert.equal(result.visible,true);
      assert.ok(result.initial[1] >= result.initial[0] && result.initial[1] < result.initial[2]);
      // Fractional banner height rounds to the nearest scroll pixel.
      assert.ok(Math.abs(result.reading[0]-result.initial[1])<=0.5);
      assert.equal(result.reading[1],result.initial[2]);
      for(const k of ['alert','cleared','noise','closed']) assert.deepEqual(result[k],result.initial,k);
      assert.ok(result.keyboard[2]<440);
      console.log('PASS mobile chat position',width);
      await page.close();
    }
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
