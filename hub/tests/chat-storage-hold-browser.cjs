'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
const storageTest=require('./chat-storage-fixture');

async function check(b,mode){
  await storageTest(b,async({p,sent,send,input,denyWrites})=>{
    const release=Promise.withResolvers(),checks=[];
    const ctx=p.context();
    await ctx.route('**/api/term/send',async r=>{
      sent.push(r.request().postDataJSON());
      if(sent.length!==1)return r.fulfill({json:{ok:true}});
      await release.promise;
      const delivery=mode==='peer'?'unconfirmed':'not-sent';
      return r.fulfill({json:{ok:false,delivery,error:'rejected'}});
    });
    await ctx.route('**/api/term/delivery',r=>{
      checks.push(r.request().postDataJSON());
      return r.fulfill({status:409,json:{code:'DELIVERY_MISSING'}});
    });
    const first=p.waitForRequest('**/api/term/send');
    await send('A');
    await first;
    await send('B');
    await input.fill('draft');
    await p.waitForFunction(()=>!chatOutboxes.get('term:2')?.[1]?.entry.saving);
    await p.evaluate(denyWrites);
    if(mode==='local')await p.evaluate(()=>{
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){
        if(this===localStorage && k.includes(':held:'))throw Error('quota');
        return set.call(this,k,v);
      };
    });
    release.resolve();
    const held=page=>page.waitForFunction(()=>chatSendRecovery.get('term:2')?.heldId &&
      chatOutboxes.get('term:2')?.length===1);
    await held(p);
    const peer=mode==='peer', page=peer?await ctx.newPage():p;
    if(peer)await page.goto(p.url());
    else await page.reload();
    await held(page);
    await page.locator('.pending-line').getByText('B',{exact:true}).waitFor();
    const marker=()=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes(':held:')).map(k=>localStorage[k]));
    assert.deepEqual(await marker(),peer?['uncertain']:mode==='local'?[]:['failed']);
    assert.equal(sent.length,1);
    assert.equal(checks.length,0);
    if(peer)await p.evaluate(()=>allowWrites());
    await page.locator(peer?'[data-chat-dismiss]':'[data-chat-retry]').click();
    await p.waitForFunction(()=>!chatSendRecovery.size&&!chatOutboxes.size);
    assert.deepEqual(sent.map(x=>x.text),peer?['A','B']:['A','A','B']);
    if(!peer)assert.equal(sent[0].deliveryId,sent[1].deliveryId);
    assert.deepEqual(checks,peer?[]:[sent[0]]);
    assert.deepEqual(await marker(),[]);
    assert.equal(await input.inputValue(),'draft');
    console.log('PASS failed receipt write',mode);
  });
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const mode of ['retry','peer','local'])await check(b,mode)}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
