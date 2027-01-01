'use strict';
module.exports=async(p,sid,id='2')=>{
  const t={id,title:'합성 터미널',startedAt:1000,exited:null,status:'idle',agent:'codex',sessionId:sid};
  const reads=[];
  await p.route('**/api/overview*',async r=>{
    const response=await r.fetch();
    const data=await response.json();
    await r.fulfill({response,json:{...data,terms:[t]}});
  });
  await p.route('**/api/term/read*',r=>{
    reads.push(Date.now());
    return r.fulfill({json:{ok:true,lines:[],status:'idle'}});
  });
  await p.route(/\/api\/(?:term\/seen|chat-progress|session\/subagents|hooks\/events)(?:\?|$)/,
    r=>r.fulfill({json:{ok:true,available:false,events:[],subagents:[]}}));
  await p.evaluate(()=>refreshOverview());
  await p.evaluate(id=>select({kind:'term',id},'chat',true),id);
  return {t,reads,feed:p.locator('.chat-scroll').first()};
};
