'use strict';
const assert = require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture=require('./chat-progress-fixture.cjs');
const {appendProgress}=require('../chat-progress-prompt');

(async()=>{
  const browser=await chromium.launch({args:['--disable-gpu']});
  try { for(const width of [320,390,768,1366]) {
    const app=await fixture(width===320?'en':'ko');
    const page=await browser.newPage({viewport:{width,height:width===390?470:850},reducedMotion:'reduce',colorScheme:width===768?'light':'dark'});
    page.setDefaultTimeout(5500);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try {
      const go=async()=>{
        await page.goto(app.url);
        await page.evaluate(id=>select({kind:'gemini',id}),app.id);
        await page.locator('.smart-switch:visible').waitFor();
      };
      await go();
      const samples=['tag','setup','single','agy-tag'].map(mode=>appendProgress('› 요청','f'.repeat(24),mode));
      for(const input of samples){
        const view=await page.evaluate(line=>formatLiveTermPreview([
          ...line.replace('ffffffff','ffff\n    ffff').split('\n'),'실제 답변',
        ]),input);
        assert.equal(view,'› 요청\n실제 답변');
      }
      const toggle=page.locator('.smart-switch'), panel=page.locator('.chat-progress-host');
      const pct=n=>page.locator(`.smart-meter[aria-valuenow="${n}"]`).waitFor();
      assert.equal(await panel.isVisible(),false);
      await toggle.press('Space');
      await page.locator('.smart-switch:enabled[aria-checked=true]').waitFor();
      const job=app.start();
      job.report(35,'원문 <img src=x>');
      await pct(35);
      await page.locator('.chat-progress-host button').press('Enter');
      await page.locator('.chat-reply-in textarea').fill('아직 입력 중');
      const pos=await page.evaluate(()=>{
        const s=document.querySelector('.chat-scroll');
        s.scrollTop=123;
        const r=new Range();r.selectNodeContents(s.querySelector('.msg'));
        getSelection().removeAllRanges();getSelection().addRange(r);
        return [s.scrollTop,String(getSelection())];
      });
      job.report(75,'두 번째');
      await pct(75);
      assert.deepEqual(await page.evaluate(()=>[document.querySelector('.chat-scroll').scrollTop,String(getSelection())]),pos);
      assert.equal(await page.locator('.chat-reply-in textarea').inputValue(),'아직 입력 중');
      assert.equal(await panel.locator('img').count(),0);
      await go();
      await pct(75);
      assert.ok(await page.locator('.smart-log').isVisible());
      assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth && document.querySelector('.chat-scroll').clientHeight>60));
      job.report(100,'완료');
      job.state('approval');
      await page.locator('[data-status=approval].chat-progress-host').waitFor();
      await pct(75);
      job.state('running');
      job.state('done',{final:true});
      await pct(100);
      const next=app.start();
      await page.locator('.smart-meter:not([aria-valuenow])').waitFor();
      next.state('failed');
      await page.locator('[data-status=failed].chat-progress-host').waitFor();
      await toggle.click();
      await panel.waitFor({state:'hidden'});
      assert.deepEqual(errors,[]);
      console.log('PASS SMART · SSE, history, selection, status and keyboard',width);
    }finally{await page.close();await app.close();}
  }
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e);process.exitCode=1; });
