'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage();
    p.setDefaultTimeout(7500);
    const a='aaaaaaaa-bbbb-cccc-dddd-000000000002',other=a.slice(0,-1)+'1';
    const t={id:'2',startedAt:51,exited:null,sessionId:a,agent:'codex'},sent=[],errors=[];
    const switchTo=async(id,start=51)=>{
      Object.assign(t,{sessionId:id,startedAt:start});
      await p.evaluate(()=>refreshOverview());
    };
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t]}}));
    await p.route('**/api/term/send',r=>{
      const d=r.request().postDataJSON();
      sent.push([d.expectedSessionId,d.expectedStartedAt,d.text]);
      return r.fulfill({json:{ok:true}});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const field=p.locator('[data-chat-prompt]:visible').first();
    await field.waitFor();
    for (const row of [{termId:'9',expectedStartedAt:51},{termId:'2',expectedStartedAt:50}]) {
      await p.evaluate(data=>{
        window.__hubActivePipelines=new Map([['b',{id:'b',status:'running',...data}]]);
        window.dispatchEvent(new Event('hub:pipeline-change'));
      },{...row,sessionId:a});
      assert.ok(await p.locator('[data-chat-pipeline-lock]').first().isHidden(),'another terminal must not block typing');
    }
    await p.evaluate(sessionId=>{
      window.__hubActivePipelines=new Map([['a',{id:'a',termId:'2',sessionId,status:'running'}]]);
      window.dispatchEvent(new Event('hub:pipeline-change'));
    },a);
    await field.fill('for A');
    await field.press('Enter');
    const row=p.locator('[data-pq-id]');
    await row.waitFor();
    await switchTo(other);
    assert.equal(await row.count(),0);
    assert.ok(await p.locator('[data-chat-pipeline-lock]').first().isHidden());
    await p.evaluate(()=>{
      window.__hubActivePipelines.clear();
      window.dispatchEvent(new Event('hub:pipeline-change'));
    });
    await field.fill('for B');
    await field.press('Enter');
    await p.waitForFunction(()=>!chatOutboxes.size);
    assert.deepEqual(sent,[[other,51,'for B']]);
    await switchTo(a,52);
    assert.equal(await row.count(),0);
    const ready=p.waitForRequest('**/api/term/send');
    await switchTo(a);
    await ready;
    await p.waitForFunction(()=>!chatOutboxes.size);
    assert.deepEqual(sent,[[other,51,'for B'],[a,51,'for A']]);
    assert.deepEqual(errors,[]);
    console.log('PASS review queue follows conversation and terminal generation');
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
