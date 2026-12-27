'use strict';
const {chromium} = require('playwright');
const assert = require('node:assert/strict');

(async()=>{
  const {app} = await require('./chat-session-fixture')();
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [390,1200]) {
      const p = await browser.newPage({viewport:{width,height:790},isMobile:width<600,hasTouch:width<600});
      p.setDefaultTimeout(6000);
      const first = 'aaaaaaaa-bbbb-cccc-dddd-000000000002';
      const term = {id:'2',agent:'codex',startedAt:1000,exited:null,sessionId:first};
      await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[term]}}));
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const chat = p.locator('#chatMsgsHost');
      await chat.getByText(/오디오 파일/).first().waitFor();
      const input = p.locator('[data-chat-prompt]:visible').first();
      await input.fill('draft');
      await p.locator('.chat-scroll').evaluate(el=>el.scrollTop=160);
      await p.locator('.chat-bottom-float:not([hidden])').waitFor({state:'attached'});

      let release, fail=true;
      const held = new Promise(done=>release=done);
      await p.route('**/api/transcript?*', async r=>{
        if (new URL(r.request().url()).searchParams.get('id')===first) {
          await held;
          return r.fulfill({json:{messages:[{role:'assistant',text:'late reply'}]}});
        }
        if (fail) return r.fulfill({json:{error:'Timeout'}});
        return r.continue();
      });
      const poll=p.waitForRequest('**/api/transcript?*');
      await p.evaluate(()=>{void document.querySelector('.chat-scroll')._triggerPoll()});
      await poll;
      term.sessionId=first.slice(0,-1)+'1';
      try {
        await p.evaluate(()=>refreshOverview());
        await chat.locator('[data-retry-transcript]').waitFor({timeout:3000});
        assert.doesNotMatch(await chat.textContent(),/오디오 파일|late reply/);
        assert.equal(await p.locator('.chat-scroll').evaluate(e=>e._smartPage?.key),undefined);
        fail=false;
        await chat.locator('[data-retry-transcript]').click();
        await chat.getByText('other',{exact:true}).waitFor();
      } finally {release()}
      await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
      assert.doesNotMatch(await chat.textContent(),/오디오 파일|late reply/);
      assert.equal(await input.inputValue(),'');
      assert.equal(await p.locator('.chat-scroll').evaluate(e=>e._smartPage.key),term.sessionId);
      assert.equal(await chat.count(),1);
      term.sessionId=first;
      await p.evaluate(()=>refreshOverview());
      assert.equal(await input.inputValue(),'draft');
      assert.deepEqual(errors,[]);
    }
    console.log('PASS late transcript, retry and draft preservation on session rebind');
  } finally {await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
