'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const run=require('./chat-storage-fixture');

async function check(b,change){
  await run(b,async({p,send,sent})=>{
    const term=await p.evaluate(()=>state.terms.find(t=>t.id==='2'));
    const ctx=p.context(),other=await ctx.newPage();
    await other.goto(p.url());
    await other.getByText('ready',{exact:true}).waitFor();
    await other.evaluate(()=>{
      state.chatEventsOnline=()=>true;
      const get=IDBObjectStore.prototype.get;
      window.bodies=0;
      IDBObjectStore.prototype.get=function(id){
        if(this.name==='pending'){
          if(!String(id).startsWith('lock:'))bodies++;
          this.transaction.addEventListener('complete',()=>window.checked=true);
        }
        return get.apply(this,arguments);
      };
    });
    const partial=!change||change.restoring||change.sessionId===null;
    let reads=0,ready=false;
    await other.route('**/api/overview*',r=>{
      reads++;
      const terms=ready?[term]:change?[{...term,...change}]:[{...term,id:'22'}];
      return r.fulfill({json:{terms,features:{deliveryReceipts:true,deliveryLookup:true}}});
    });
    await ctx.setOffline(true);
    for(const msg of ['A','B'])await send(msg);
    await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[1]?.entry.saving===false);
    await p.goto('about:blank');
    const initial=other.waitForResponse('**/api/overview*');
    await ctx.setOffline(false);
    await initial;
    await other.waitForFunction(()=>!state.terms.some(t=>t.id==='2'&&!t.restoring&&t.startedAt===123&&t.sessionId?.endsWith('002')&&!t.account?.id));
    await other.waitForFunction(()=>window.checked);
    assert.equal(await other.evaluate(()=>bodies),0);
    assert.equal(await other.evaluate(()=>chatOutboxes.size+chatSendRecovery.size),0);
    assert.deepEqual(sent,[]);
    const done=other.waitForResponse(r=>r.url().endsWith('/api/term/send')&&r.request().postDataJSON().text==='B',{timeout:3100}).catch(()=>null);
    ready=true;
    if(!partial)await other.evaluate(()=>refreshOverview());
    const result=await done;
    assert.ok(result,'delivery should resume after binding');
    console.log('PASS warm tab rebind',change,reads);
    await other.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.deepEqual(sent.map(x=>x.text),['A','B']);
    assert.equal(new Set(sent.map(x=>x.deliveryId)).size,2);
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const change of [{sessionId:'other'},{sessionId:null},{account:{id:'B'}},{startedAt:456},{restoring:true},null])await check(b,change);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
