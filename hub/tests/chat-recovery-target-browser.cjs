'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for (const changed of [false,true]) {
      const p=await b.newPage();
      p.setDefaultTimeout(6500);
      const start='aaaaaaaa-bbbb-cccc-dddd-000000000002',next=start.slice(0,-1)+'1';
      const t={id:'2',agent:'codex',startedAt:51,exited:null,sessionId:start};
      const recovered=[],sent=[];
      await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t]}}));
      await p.route('**/api/term/new',r=>{
        recovered.push(r.request().postDataJSON().resume);
        return r.fulfill({json:{ok:false,error:'fixture recovery'}});
      });
      let release;
      const held=new Promise(resolve=>release=resolve);
      await p.route('**/api/term/send',async r=>{
        sent.push(r.request().postDataJSON().expectedSessionId);
        await held;
        return r.fulfill({json:{ok:false,code:'CODEX_SOURCE_MISSING',error:'missing',delivery:'not-sent'}});
      });
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const input=p.locator('[data-chat-prompt]:visible').first();
      await input.waitFor();
      t.sessionId=next;
      await p.evaluate(()=>refreshOverview());
      const request=p.waitForRequest('**/api/term/send');
      await input.fill('hello');
      await input.press('Enter');
      try {
        await request;
        if(changed){
          t.sessionId=start;
          await p.evaluate(()=>refreshOverview());
          await input.fill('other draft');
        }
      } finally {release()}
      await p.waitForFunction(()=>!chatOutboxes.size);
      assert.deepEqual(sent,[next]);
      assert.deepEqual(recovered,changed?[]:[next]);
      assert.equal(await input.inputValue(),changed?'other draft':'hello');
    }
    console.log('PASS recovery scoped to the submitted conversation');
  } finally {await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
