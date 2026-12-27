'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fixture=require('./chat-session-fixture');

(async()=>{
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [320,390,1200]){
      const {app,data}=await fixture();
      let p,release;
      try {
        const mobile=width<600;
        p=await browser.newPage({viewport:{width,height:740},hasTouch:mobile,isMobile:mobile});
        p.setDefaultTimeout(6000);
        const errors=[];
        p.on('pageerror',e=>errors.push(e.message));
        await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
        await p.locator('.chat-live-pre').waitFor();
        const feed=p.locator('.chat-scroll'),chip=p.locator('.chat-bottom-float button');
        const moveUp=async()=>{
          await feed.evaluate(el=>el.scrollTop=160);
          await chip.waitFor();
        };
        const click=()=>mobile?chip.tap():chip.click();
        const gap=()=>feed.evaluate(el=>el.scrollHeight-el.scrollTop-el.clientHeight);
        await moveUp();
        data.rev++;
        data.messages.push({role:'assistant',text:'⚙ read test.js'});
        await feed.evaluate(el=>el._triggerPoll());
        assert.match(await chip.innerText(),/작업 중/);
        const before=await gap();
        assert.ok(before>400);
        // Block both transcript and terminal reads. The button can use the page already in memory.
        data.live=new Promise(r=>{release=r});
        await click();
        await p.waitForTimeout(100);
        const after=await gap();
        assert.ok(Math.abs(after)<=2,'working chip should reach end before the next response');
        console.log('Remaining pixels before and after',width,before,after);
        release();
        await moveUp();
        data.rev++;
        // The click attaches deferred rows before the message animation observer runs.
        await p.addStyleTag({content:'[data-gi="'+data.messages.length+'"] { animation-play-state: paused !important; }'});
        data.messages.push({role:'assistant',text:'First unread'},{role:'assistant',text:'Another line\n'.repeat(100)});
        await feed.evaluate(el=>el._triggerPoll());
        assert.match(await chip.innerText(),/새 응답 2/);
        await click();
        const first=p.locator('.msg.assistant:focus').filter({hasText:'First unread'});
        await first.waitFor();
        const offset=await first.evaluate(el=>el.getBoundingClientRect().top-el.closest('.chat-scroll').getBoundingClientRect().top-12);
        assert.ok(Math.abs(offset)<2,'first unread offset '+offset);
        await click();
        assert.ok(await gap()<=2);
        assert.deepEqual(errors,[]);
        console.log('PASS instant bottom and first unread',width);
      }finally{release?.();await p?.close();await app.close()}
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
