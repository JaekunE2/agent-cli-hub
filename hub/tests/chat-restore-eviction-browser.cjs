'use strict';
const assert=require('node:assert/strict');
const verify=require('./chat-reading-fixture');
async function check(n){
  await verify(async({p,feed,leave,add,select,evict})=>{
    await leave();
    if(n>320)await evict();
    add(n);
    const sid=await p.evaluate(()=>state.terms.find(t=>t.id==='2').sessionId);
    let hiddenReads=0;
    await p.route('**/api/transcript?*',r=>{
      const q=new URL(r.request().url()).searchParams;
      if(q.get('id')!==sid||(!q.has('at')&&Number(q.get('limit'))<=120))return r.fallback();
      hiddenReads++;
      return r.fulfill({status:404,json:{hidden:true,error:'hidden after open'}});
    });
    await select('2');
    await feed.locator('#chatMsgsHost').getByText('hidden after open',{exact:true}).waitFor();
    assert.equal(hiddenReads,1);
    assert.equal(await feed.locator('[data-gi]').count(),0);
    assert.deepEqual(await feed.evaluate((el,id)=>[!!el._smartPage,el._chatTranscriptEnd,
      [...chatTranscriptCache.keys()].some(k=>k.startsWith(id+':')),!!ChatFeed.position('cli:'+id)],sid),[false,0,false,false]);
    console.log('PASS hidden during restore',n);
  });
}
async function budget(){
  await verify(async({p,feed,leave,evict,add,here})=>{
    await leave();
    await evict();
    add(2600);
    await here();
    await feed.locator('[data-read-next]').waitFor();
    await leave();
    const result=await p.evaluate(()=>{
      const sid=state.terms.find(t=>t.id==='2').sessionId;
      const key=sid+':120';
      const entry=chatTranscriptCache.get(key);
      const size=page=>page.messages.reduce((n,m)=>n+m.text.length,0);
      const cost=size(entry.data)+size(entry.reading);
      // Leave room for the live tail alone. The combined entry must be evicted.
      const n=4*1024*1024-size(entry.data);
      const exact=entry.chars===cost;
      for(const k of chatTranscriptCache.keys())if(k!==key)chatTranscriptCache.delete(k);
      const fill=(k,length)=>cacheTranscript(k+':1',{total:1,messages:[{text:'x'.repeat(length)}]});
      fill('large',n);
      fill('active',1);
      return [exact,chatTranscriptCache.has(key),chatTranscriptCache.has('large:1')];
    });
    assert.deepEqual(result,[true,false,true]);
    console.log('PASS reading window included in cache limit');
  });
}
check(160).then(()=>check(3000)).then(budget).catch(e=>{console.error(e);process.exitCode=1});
