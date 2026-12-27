'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage();
    p.setDefaultTimeout(5000);
    const t={id:'1',agent:'codex',status:'idle',exited:null,startedAt:1,lastInputAt:2,turnEndedAt:3,seenAt:1,unreadDone:true};
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t],features:{manualUnread:true}}}));
    await p.route('**/api/term/seen',r=>r.fulfill({status:500,json:{error:'fixture'}}));
    await p.goto(app.url);
    await p.waitForFunction(()=>booted&&state.unreadTerms.has('1'));
    const result=await p.evaluate(async()=>{
      const messages=[];
      window.toast=msg=>messages.push(msg);
      await markCompletedSessionsSeen();
      return {messages,unread:state.unreadTerms.has('1')};
    });
    assert.deepEqual(result,{messages:['fixture'],unread:true});
    const sent=[];
    await p.route('**/api/term/seen',async r=>{
      const body=r.request().postDataJSON();
      sent.push(body);
      await r.fulfill({json:{ok:true,items:body.items?.map(row=>({...row,at:row.doneAt}))}});
    });
    const remaining=await p.evaluate(async()=>{
      state.features.completionBatch=true;
      const first=markCompletedSessionsSeen();
      const second=markCompletedSessionsSeen();
      state.terms.push({...state.terms[0],id:'2',turnEndedAt:5});
      state.unreadTerms.add('2');
      await Promise.all([first,second]);
      return [...state.unreadTerms];
    });
    assert.deepEqual(sent,[{items:[{id:'1',startedAt:1,sessionId:'',doneAt:3}]}]);
    assert.deepEqual(remaining,['2']);
    await p.evaluate(()=>{
      state.features.completionBatch=false;
      return markCompletedSessionsSeen();
    });
    assert.deepEqual(sent[1],{id:'2',startedAt:1,sessionId:'',doneAt:5,at:5});
    assert.equal(await p.evaluate(()=>state.unreadTerms.size),0);
    console.log('PASS bulk acknowledgement on error, double click, new completion and legacy server');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
