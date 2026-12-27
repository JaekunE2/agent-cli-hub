'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage({viewport:{width:320,height:740}});
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>{throw e});
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    let first;
    const writes=[];
    await p.route('**/api/term/chat-queue**',r=>{
      const query=new URL(r.request().url()).searchParams;
      if(r.request().method()==='POST'){
        writes.push(r.request().postDataJSON());
        return r.fulfill({json:{items:[]}});
      }
      const sid=query.get('expectedSessionId');
      assert.equal(query.get('expectedStartedAt'),'20');
      if(sid==='one'){first=r;return}
      const item=sid==='two'
        ? {id:'q',state:'not-sent',otherSession:true}
        : {id:'next',text:'ready',state:'queued'};
      return r.fulfill({json:{live:true,items:[item]}});
    });
    await p.evaluate(()=>{
      const root=document.body.appendChild(document.createElement('div'));
      root.style='position:fixed;inset:0;z-index:10000';
      const sync=mountChatQueue(root,{_liveChatHints:[]});
      window.change=sessionId=>{
        sync({id:'45',startedAt:20,sessionId,queuedChatCount:1,queuedChatState:'queued'});
        root.openQueue();
      };
    });
    const pending=p.waitForRequest('**/api/term/chat-queue**');
    await p.evaluate(()=>change('one'));
    await pending;
    await p.evaluate(()=>change('two'));
    const list=p.locator('[data-queue-id]');
    await list.getByText(/다른 대화의 메시지/).waitFor();
    await first.fulfill({json:{live:true,items:[{id:'q',state:'queued',text:'stale'}]}});
    await p.waitForLoadState('networkidle');
    assert.doesNotMatch(await list.innerText(),/stale|다시 전송|수정|즉시 보내기/);
    assert.equal(writes.length,0);
    await p.evaluate(()=>change('three'));
    await list.getByText('즉시 보내기').click();
    await list.waitFor({state:'detached'});
    assert.equal(writes.length,1);
    assert.deepEqual([writes[0].id,writes[0].expectedStartedAt,writes[0].expectedSessionId],['next',20,'three']);
    console.log('PASS late queue responses and session-specific actions');
  } finally {await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
