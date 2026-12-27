'use strict';
const assert=require('node:assert/strict');

// Delay IndexedDB's notification without blocking the main thread or changing the Hub code.
function pauseStorage(mode) {
  const open=IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction=function(store,access){
    const tx=open.apply(this,arguments);
    if(store!=='pending'||access!==(mode.startsWith('read')?'readonly':'readwrite'))return tx;
    IDBDatabase.prototype.transaction=open;
    const event=mode.endsWith('fail')?'abort':'complete';
    Object.defineProperty(tx,'on'+event,{set(fn){
      tx.addEventListener(event,e=>{window.resumeStorage=()=>fn.call(tx,e)});
    }});
    if(event==='abort')queueMicrotask(()=>tx.abort());
    return tx;
  };
}

function denyWrites(){
  const fn=IDBDatabase.prototype.transaction;
  window.allowWrites=()=>{IDBDatabase.prototype.transaction=fn};
  IDBDatabase.prototype.transaction=function(name,access){
    const tx=fn.apply(this,arguments);
    if(name==='pending'&&access==='readwrite')queueMicrotask(()=>tx.abort());
    return tx;
  };
}

module.exports=async function storageTest(browser,run){
  const {app,data}=await require('./chat-session-fixture')();
  const ctx=await browser.newContext({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
  const p=await ctx.newPage();
  const term={id:'2',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',agent:'codex',status:'idle',exited:null,startedAt:123};
  const sent=[],errors=[];
  try {
    ctx.setDefaultTimeout(8000);
    const watch=page=>page.on('pageerror',err=>errors.push(err.message));
    watch(p);
    ctx.on('page',watch);
    data.messages.splice(0,Infinity,{role:'assistant',text:'ready'});
    await ctx.route('**/api/overview*',r=>r.fulfill({json:{terms:[term],features:{deliveryReceipts:true,deliveryLookup:true}}}));
    await ctx.route('**/api/term/send',r=>{
      sent.push(r.request().postDataJSON());
      return r.fulfill({json:{ok:true}});
    });
    const input=p.locator('[data-chat-prompt]:visible').first();
    const open=async()=>{
      await p.goto(app.url+'/?open=t:2&tab=chat');
      await p.getByText('ready',{exact:true}).waitFor();
    };
    await open();
    const send=async text=>{
      await input.fill(text);
      await input.press('Enter');
      assert.equal(await input.inputValue(),'');
    };
    await run({p,input,open,send,sent,pauseStorage,denyWrites});
    assert.deepEqual(errors,[]);
  }finally{await ctx.close();await app.close()}
};
