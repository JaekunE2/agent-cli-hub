'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const run=require('./chat-storage-fixture');
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    await run(b,async({p,send,sent})=>{
      const ctx=p.context();
      const original=await p.evaluate(()=>state.terms.find(t=>String(t.id)==='2'));
      const readers=[];
      for(const change of [{account:{id:'other'}},{sessionId:'other'},{startedAt:888}]){
        const other=await ctx.newPage();
        await other.route('**/api/overview*',r=>r.fulfill({json:{terms:[{...original,...change}],
          features:{deliveryReceipts:true,deliveryLookup:true}}}));
        await other.goto(p.url());
        await other.waitForFunction(()=>booted&&state.terms.length);
        await other.evaluate(()=>{
          window.reads=[];
          const get=IDBObjectStore.prototype.get;
          IDBObjectStore.prototype.get=function(key){
            if(this.name==='pending'){
              reads.push(key);
              this.transaction.addEventListener('complete',()=>window.orderChecked=true);
            }
            return get.apply(this,arguments);
          };
        });
        readers.push(other);
      }
      await ctx.setOffline(true);
      await send('전달 대상 검증');
      await p.waitForFunction(()=>chatOutboxes.get('term:2')?.[0]?.offline);
      await p.goto('about:blank');
      await ctx.setOffline(false);
      for(const other of readers){
        await other.waitForFunction(()=>window.orderChecked);
        await other.evaluate(()=>refreshOverview());
        assert.ok(await other.evaluate(()=>reads.every(k=>k.startsWith('lock:order:'))));
        assert.equal(await other.evaluate(()=>chatOutboxes.size+chatSendRecovery.size),0);
      }
      assert.deepEqual(sent,[]);
      console.log('PASS other accounts, sessions and generations never read the queued text');
    });
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
