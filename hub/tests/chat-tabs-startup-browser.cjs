'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const run=require('./chat-storage-fixture');

function observeReads(){
  window.bodies=0;
  for(const name of ['get','getAll']){
    const fn=IDBObjectStore.prototype[name];
    IDBObjectStore.prototype[name]=function(...args){
      const request=fn.apply(this,args);
      if(this.name==='pending'){
        request.addEventListener('success',()=>{
          for(const row of [].concat(request.result))if(row?.text)bodies++;
        });
        this.transaction.addEventListener('complete',()=>window.loaded=true);
      }
      return request;
    };
  }
}

async function check(b,change){
  await run(b,async({p,send,sent})=>{
    const term=await p.evaluate(()=>state.terms.find(t=>String(t.id)==='2'));
    await p.evaluate(()=>Object.defineProperty(navigator,'onLine',{value:false,configurable:true}));
    for(const msg of ['A','B'])await send(msg);
    await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[1]?.entry.saving===false);
    const other=await p.context().newPage();
    await other.addInitScript(observeReads);
    let target={...term,...change};
    await other.route('**/api/overview*',r=>r.fulfill({json:{
      terms:[target],features:{deliveryReceipts:true,deliveryLookup:true}
    }}));
    await other.goto(p.url());
    await other.waitForFunction(()=>booted&&window.loaded);
    await other.evaluate(()=>refreshOverview());
    assert.deepEqual(await other.evaluate(()=>[bodies,chatOutboxes.size,chatSendRecovery.size]),[0,0,0]);
    assert.deepEqual(sent,[]);
    if(change.account){
      const input=other.locator('[data-chat-prompt]:visible').first();
      await input.fill('C');
      await Promise.all([other.waitForResponse('**/api/term/send'),input.press('Enter')]);
    }else{
      target=term;
      const done=other.waitForResponse(r=>r.url().endsWith('/api/term/send')&&r.request().postDataJSON().text==='B');
      await other.evaluate(()=>refreshOverview());
      await done;
    }
    await other.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    await p.evaluate(()=>{delete navigator.onLine;return refreshOverview()});
    await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.deepEqual(sent.map(r=>r.text),change.account?['C','A','B']:['A','B']);
    console.log('PASS scoped cold start and ordered rebind',Object.keys(change)[0]);
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const change of [{account:{id:'other'}},{startedAt:456},{sessionId:'other'},{restoring:true}])
      await check(b,change);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
