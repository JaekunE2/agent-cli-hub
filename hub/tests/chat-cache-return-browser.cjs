'use strict';
const assert=require('node:assert/strict');
require('./sidechat-fixture.cjs')(async({p,feed,change,jobs})=>{
  const sid=await p.evaluate(()=>state.terms.find(t=>t.id==='2').sessionId);
  const seen=[];
  await p.route('**/api/transcript?*',r=>{
    const query=new URL(r.request().url()).searchParams;
    if(query.get('id')!==sid)return r.fallback();
    const limit=Number(query.get('limit')),base=500-limit;
    seen.push([limit,query.get('ifTag')]);
    const messages=Array.from({length:limit},(_,i)=>({role:i%4?'assistant':'user',text:'기록 '+(base+i)}));
    const result={id:'old',agent:'agy',afterIndex:499,question:'요청',status:'done',reply:'결과'};
    return r.fulfill({json:{messages,base,total:500,etag:'tag'+limit,rowRevision:'r'+limit,directCalls:[result],directRev:'ok'}});
  });
  for(const index of [220,60]){
    await feed.locator('[data-load-older]').evaluate(e=>e.click());
    await feed.locator('[data-gi="'+index+'"]').waitFor({state:'attached'});
  }
  assert.deepEqual(await p.evaluate(id=>{
    const entry=chatTranscriptCache.get(id+':440');
    return [chatTranscriptCache.size,!!entry?.data,!!entry?.data.directCalls];
  },sid),[1,true,false]);
  const draft=p.locator('[data-chat-prompt]:visible').first();
  await draft.fill('이어서 작성');
  await feed.evaluate(el=>{el.scrollTop=el.scrollHeight;el._chatScrollFn()});
  await change('1');
  await p.context().setOffline(true);
  await change('2');
  await feed.locator('[data-gi="499"]').waitFor({state:'attached'});
  assert.equal(await feed.locator('[data-gi]').count(),120);
  assert.equal(await feed.evaluate(el=>el._chatTranscriptEnd),500);
  assert.equal(await feed.locator('.msg-direct-a').count(),1);
  assert.equal(await draft.inputValue(),'이어서 작성');
  await p.context().setOffline(false);
  await feed.evaluate(el=>el._triggerPoll());
  assert.deepEqual(seen.find(([limit])=>limit===120),[120,null]);
  assert.equal(await feed.locator('.msg-direct-a').count(),1);
  assert.equal(jobs.length,0);
  console.log('PASS expanded history to offline tail and correct online validation');
},390).catch(e=>{console.error(e);process.exitCode=1});
