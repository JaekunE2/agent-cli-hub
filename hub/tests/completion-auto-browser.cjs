'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  const gate=Promise.withResolvers();
  try{
    const p=await b.newPage();
    p.setDefaultTimeout(5000);
    const t={id:'1',agent:'codex',status:'idle',exited:null,startedAt:1,lastInputAt:2,turnEndedAt:3,seenAt:1,manualUnread:true,unreadDone:true};
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t]}}));
    await p.route('**/api/term/seen',async r=>{
      const {at,startedAt,doneAt}=r.request().postDataJSON();
      assert.equal(startedAt,1);
      assert.equal(doneAt,undefined);
      await gate.promise;
      await r.fulfill({json:{ok:true,seenAt:at}});
    });
    await p.goto(app.url);
    await p.waitForFunction(()=>booted&&state.unreadTerms.has('1'));
    const count=await p.evaluate(()=>{
      const request=api;
      window.sent=[];window.waiting=[];
      api=(url,options)=>{
        const promise=request(url,options);
        if (url==='/api/term/seen') {
          sent.push(options.body.at);
          waiting.push(promise);
        }
        return promise;
      };
      const t=state.terms[0];
      for(let i=0;i<12;i++)markTermSeen(t);
      Object.assign(t,{turnEndedAt:5,lastInputAt:4,manualUnread:false});
      markTermSeen(t);
      receiveTermSeen({id:t.id,startedAt:1,manual:5});
      return sent;
    });
    gate.resolve();
    await p.evaluate(()=>Promise.all(waiting));
    assert.deepEqual(count,[3,5]);
    assert.equal(await p.evaluate(()=>state.terms[0].manualUnread),true);
    console.log('PASS automatic reads coalesce while pending and respect a later manual flag');
  }finally{gate.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
