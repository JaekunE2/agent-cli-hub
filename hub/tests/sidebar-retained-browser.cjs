'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const now=Date.now();
    const terms=Array.from({length:120},(_,i)=>({
      id:String(i+1),title:'Session '+i,agent:'codex',exited:null,startedAt:now-i,lastActivityAt:now,
      status:i%4?'idle':'busy',sessionId:'aaaaaaaa-bbbb-cccc-dddd-'+String(i+1).padStart(12,'0')
    }));
    for(const width of [1280,390]){
      const p=await b.newPage({viewport:{width,height:780},isMobile:width<700,hasTouch:width<700});
      p.setDefaultTimeout(7000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/overview*',r=>r.fulfill({json:{terms}}));
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const input=p.locator('[data-chat-prompt]:visible').first();
      await input.waitFor();
      const counts=await p.evaluate(()=>{
        const side=document.querySelector('#side');
        renderSide(false);
        const get=Storage.prototype.getItem,top=Object.getOwnPropertyDescriptor(Element.prototype,'scrollTop');
        let reads=0,layouts=0;
        Storage.prototype.getItem=function(k){
          if(k==='ach.directCalls.v1')reads++;
          return get.call(this,k);
        };
        Object.defineProperty(side,'scrollTop',{configurable:true,get(){layouts++;return top.get.call(this)},set:top.set});
        try {
          window.original=side.querySelector('[data-key="term:2"]');
          for (const id of ['3','4','2']) {state.sel.id=id;renderSide(false);renderSide()}
          return [reads,layouts,original?.isConnected,side.querySelectorAll('.srow').length];
        } finally {Storage.prototype.getItem=get;delete side.scrollTop}
      });
      assert.deepEqual(counts,[3,0,true,120]);
      assert.deepEqual(await p.evaluate(()=>['.sel',':not(.sel)'].map(s=>
        getComputedStyle(document.querySelector('.side-history .srow'+s)).contentVisibility)),['visible','auto']);
      await input.fill('first');
      const key=terms[1].sessionId;
      await p.waitForFunction(k=>HUB_UX.drafts.get(k)==='first',key);
      if(width<700)await p.evaluate(()=>setSidebarOpen(true));
      const badge=p.locator('#side [data-key="term:2"] .draft');
      await badge.waitFor({state:'attached'});
      await p.evaluate(k=>HUB_UX.drafts.clear(k),key);
      assert.equal(await badge.count(),0);
      assert.ok(await p.evaluate(()=>original.isConnected));
      assert.deepEqual(await p.evaluate(()=>{
        const t=state.terms[5];
        t.sessionId=null;
        renderSide();
        const has=()=>!!document.querySelector('[data-key="term:6"] .draft');
        HUB_UX.drafts.set(termDraftKey(6),'old');
        const before=has();
        t.startedAt++;
        renderSide();
        return [before,has()];
      }),[true,false]);
      assert.deepEqual(errors,[]);
      console.log('PASS retained sidebar, reads and draft',width);
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
