'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:320,height:720},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    let reads=0,writes=0;
    await p.route('**/api/term/chat-queue**',r=>{
      if (r.request().method()==='POST') {writes++;return}
      if (++reads===1) return;
      const item={id:'q',text:'test',state:'queued',revision:'v1',editable:true,startedAt:11};
      return r.fulfill({json:{live:true,items:writes?[]:[item]}});
    });
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    await p.evaluate(()=>{
      const call=api;
      api=(path,opts)=>{
        if(path.startsWith('/api/term/chat-queue') && opts?.signal)
          opts.signal=AbortSignal.any([opts.signal,AbortSignal.timeout(320)]);
        return call(path,opts);
      };
      const root=window.q=document.body.appendChild(document.createElement('div'));
      root.style='position:fixed;inset:0;z-index:10000';
      const sync=mountChatQueue(root,{_liveChatHints:[]});
      sync({id:'25',startedAt:11,queuedChatCount:1,queuedChatState:'queued'});
      root.openQueue();
    });
    const note=p.locator('[data-queue-note]');
    await note.getByText('다시 불러오기').tap();
    const button=p.locator('[data-queue-action=send-now]');
    await button.tap();
    await p.waitForFunction(()=>q.querySelector('ol').hasAttribute('aria-busy'));
    await button.evaluate(el=>el.click());
    await p.waitForFunction(()=>q.hidden&&!q.querySelector('[aria-busy], [inert], [data-queue-id]'));
    assert.deepEqual([reads,writes],[3,1]);
    console.log('PASS stalled read recovers and a lost action only refreshes status');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
