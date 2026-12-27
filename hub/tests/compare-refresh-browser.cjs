'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:320,height:700}});
  p.setDefaultTimeout(5000);
  await p.goto(app.url);
  await p.waitForFunction(()=>booted&&state.terms.length===2);
  const report=await p.evaluate(async()=>{
   const orig=api,delay=Promise.withResolvers();
   const terms=state.terms;
   terms[0].sessionId='test';terms[0].startedAt=52;terms[1].startedAt=53;
   let overview=0,calls=0,tagged=0,aborted=false,scoped=false;
   api=async(path,opts)=>{
    if(path==='/api/overview'){overview++;return {terms}}
    if(path.startsWith('/api/transcript?')){
     if(++calls>1){
      if(path.includes('ifTag=rev1'))tagged++;
      opts?.signal?.addEventListener('abort',()=>{aborted=true});
      await delay.promise;
      return {unchanged:true};
     }
     return {etag:'rev1',messages:['answer','⚙ exec one','[[HUB_PROGRESS|'+'a'.repeat(24)+'|60|done]]']
      .map(text=>({role:'assistant',text}))};
    }
    if(path.startsWith('/api/term/read?')){
     scoped=path.includes('expectedStartedAt=53');
     return {ok:true,...terms[1],lines:['live output']};
    }
    return orig(path,opts);
   };
   await window.openCompareDrawer();
   const q=s=>document.querySelector(s);
   const before=q('[data-cmp-grid] pre');
   const rows=Array.from(document.querySelectorAll('[data-cmp-grid] pre'),n=>n.textContent);
   for(let i=0;i<8;i++)q('[data-cmp-refresh]').click();
   await new Promise(requestAnimationFrame);
   delay.resolve();
   await new Promise(requestAnimationFrame);
   const kept=before===q('[data-cmp-grid] pre');
   const reads=calls;
   q('[data-cmp-refresh]').click();
   q('[data-drw-close]').click();
   await new Promise(requestAnimationFrame);
   api=orig;
   return {overview,reads,rows,kept,tagged,aborted,scoped};
  });
  console.log(report);
  assert.deepEqual(report,{overview:0,reads:2,rows:['answer','live output'],kept:true,tagged:2,aborted:true,scoped:true});
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
