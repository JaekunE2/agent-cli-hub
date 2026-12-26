'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,1280]){
      const p=await b.newPage({viewport:{width,height:710},isMobile:width===320,hasTouch:width===320});
      const press=el=>width===320?el.tap():el.click();
      p.setDefaultTimeout(6500);
      const posts=[];
      let inputLines=['›'];
      await p.route('**/api/term/read?**',r=>r.fulfill({json:{ok:true,status:'idle',startedAt:1000,
        turnStoppedAt:2000,lastInputAt:1500,inputLines,lines:inputLines}}));
      await p.route('**/api/term/send',r=>{
        posts.push(r.request().postDataJSON());
        return r.fulfill({json:{ok:true}});
      });
      await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      const input=p.locator('[data-chat-prompt]:visible');
      const send=p.locator('.chat-send-btn:visible');
      const ask=p.locator('[data-goal-confirm]');
      await input.fill('/goal clear');
      await press(send);
      await ask.waitFor();
      assert.equal(posts.length,0);
      assert.ok(await ask.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await press(ask.getByText('목표 유지'));
      assert.match(await input.inputValue(),/clear$/);
      await press(send);
      await press(ask.getByText('목표 삭제'));
      await input.waitFor();
      await p.waitForFunction(()=>!document.querySelector('[data-chat-prompt]').value);
      assert.equal(posts.length,1);
      assert.equal(posts[0].text,'/goal clear');
      assert.equal(posts[0].nativeSlash,true);
      inputLines=['Replace goal?','New objective: 새 작업','› 1. Replace current goal','  2. Cancel','','enter select · esc back'];
      await p.reload();
      const card=p.locator('[data-prompt-card]');
      await card.waitFor();
      await Promise.all([p.waitForResponse(r=>r.url().endsWith('/api/term/send')),press(card.locator('[data-prompt-idx="1"]'))]);
      assert.deepEqual(posts[1]?.keys,['down','enter']);
      assert.equal(posts[1].expectedStartedAt,1000);
      await p.reload();
      await card.waitFor();
      inputLines=['›'];
      await press(card.locator('[data-prompt-idx="0"]'));
      await card.waitFor({state:'detached'});
      assert.equal(posts.length,2);
      inputLines=['Clear goal?','  Yes','❯ No (recommended)','Enter to confirm · Esc to cancel'];
      await p.reload();
      await card.waitFor();
      assert.match(await card.locator('[aria-current=true]').innerText(),/No/);
      await p.locator('.chat-scroll').first().evaluate(el=>{el.scrollTop=0});
      await p.locator('.scroll-bottom-btn:visible').getByText('선택 대기 중').waitFor();
      assert.equal(posts.length,2);
      console.log('PASS goal clear, keep and paused menu',width);
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
