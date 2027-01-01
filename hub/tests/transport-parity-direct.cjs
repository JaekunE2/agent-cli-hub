'use strict';
const a=require('node:assert/strict');
module.exports=async ctx=>{
  const {p,server,id,width}=ctx,sid=id(width+1);
  const job=await require('./transport-parity-job.cjs')(ctx,{sessionId:sid,callId:'dc-feed'});
  let parts=0,bodies=0,calls=0,lost=false;
  try{
    let text=job.reply;
    const query='?id='+sid+'&termId=2&directMode=delta';
    const get=async path=>(await server.api('transcript'+path)).json();
    const callsPage=await get('/direct-calls'+query),page=await get(query);
    a.equal(callsPage.directCalls[0].reply,text);
    console.log('transcript messages, calls endpoint, transcript calls',page.messages.length,callsPage.directCalls.length,page.directCalls?.length);
    a.deepEqual(page.directCalls?.map(c=>c.reply),[text]);
    await p.route('**/api/transcript?*',async route=>{
      const response=await route.fetch(),json=await response.json();
      if(json.messages)bodies++;
      if(json.directCalls)calls++;
      if(json.directDelta?.parts.length){
        parts++;
        if(lost){json.directDelta.parts[0].offset++;lost=false}
      }
      await route.fulfill({response,json});
    });
    const {feed}=await require('./transport-parity-term.cjs')(p,sid);
    const body=feed.locator('[data-direct-body]');
    await body.filter({hasText:text}).waitFor();
    const advance=async(end=false)=>{
      await job.step(end);
      text=job.reply;
      await feed.evaluate(el=>el._triggerPoll());
    };
    await body.evaluate(el=>{
      window.first=el;window.renders=0;
      const patch=ChatFeed.patch;
      ChatFeed.patch=(host,...args)=>{
        if(host.id==='chatMsgsHost')renders++;
        return patch(host,...args);
      };
    });
    const draft=p.locator('[data-chat-prompt]:visible').first();
    for(let i=0;i<6;i++)await advance();
    await draft.fill('초안 유지');
    await feed.evaluate(e=>e.scrollTop-=300);
    await advance();
    a.equal(await body.textContent(),text);
    await body.evaluate(el=>getSelection().selectAllChildren(el));
    await advance();
    a.notEqual(await body.textContent(),text);
    await p.evaluate(()=>getSelection().removeAllRanges());
    await body.filter({hasText:text}).waitFor();
    a.deepEqual(await body.evaluate(el=>[el===first,renders]),[true,0]);
    a.deepEqual([bodies,calls,parts],[1,1,8]);
    lost=true;
    await advance();
    await body.filter({hasText:text}).waitFor();
    a.deepEqual([bodies,calls],[1,2]);
    await advance(true);
    await feed.locator('.msg-direct-a').filter({hasText:text}).waitFor();
    a.equal(await body.count(),0);
    a.equal(await draft.inputValue(),'초안 유지');
  }finally{job.close()}
};
