'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    const writes=[];
    let item={id:'msg',state:'queued',editable:true,text:'first',revision:'v1',startedAt:13};
    await p.route('**/api/term/chat-queue**',r=>{
      if(r.request().method()==='POST') writes.push(r.request().postDataJSON());
      return r.fulfill({json:{live:true,items:[item]}});
    });
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    await p.evaluate(()=>{
      const root=window.q=document.body.appendChild(document.createElement('div'));
      root.style='position:fixed;inset:0;z-index:10000';
      const sync=mountChatQueue(q,{_liveChatHints:[]});
      sync({id:'42',startedAt:13,queuedChatCount:1,queuedChatState:'queued'});
      q.openQueue();
    });
    const row=p.locator('[data-queue-id]');
    await row.getByText('first').waitFor();
    item={...item,text:'changed',revision:'v2'};
    await p.evaluate(()=>{
      getSelection().selectAllChildren(q.querySelector('.chat-queue-text'));
      q.openQueue();
    });
    await p.waitForFunction(()=>q.querySelector('[data-feed-paused]'));
    await row.getByText('first').waitFor();
    await row.locator('[data-queue-action="send-now"]').evaluate(el=>el.click());
    await p.evaluate(()=>getSelection().removeAllRanges());
    await row.getByText('changed').waitFor();
    assert.equal(writes.length,0);
    await Promise.all([p.waitForResponse(r=>r.url().endsWith('/chat-queue')),row.getByText('즉시 보내기').tap()]);
    assert.deepEqual(writes.map(x=>[x.id,x.revision]),[['msg','v2']]);
    console.log('PASS queue edits stay scoped to visible text');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
