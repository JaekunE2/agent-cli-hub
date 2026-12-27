'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const {app}=await require('./chat-session-fixture')(),b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage();
  await p.goto(app.url+'/#home');await p.waitForFunction(()=>booted);
  const counts=await p.evaluate(async()=>{
   const prev=window.fetch, gate=Promise.withResolvers();
   let reads=0,writes=0;
   window.fetch=async (url,init)=>{
    if(url==='/api/overview?test=1'){
     reads++;await gate.promise;return Response.json({terms:[]})
    }
    if(url==='/api/term/stream'){
     writes++;return Response.json({ok:true,inputId:JSON.parse(init.body).inputId})
    }
    return prev(url,init)
   };
   try{
    state.features={streamReceipts:true};
    const snap=()=>api('/api/overview?test=1'),list=[snap()];
    const send=extra=>api('/api/term/stream',{method:'POST',body:{id:'2',expectedStartedAt:1000,...extra}});
    for(const data of 'abcdefghij'){await send({data});list.push(snap())}
    await send({cols:80,rows:25});list.push(snap());
    const typing=reads;
    await send({data:'\r'});list.push(snap());
    gate.resolve();await Promise.all(list);
    return {typing,afterEnter:reads,readsRequested:list.length,writes}
   }finally{window.fetch=prev}
  });
  assert.deepEqual(counts,{typing:1,afterEnter:2,readsRequested:13,writes:12});
  console.log('PASS only submitted commands invalidate concurrent session reads');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
