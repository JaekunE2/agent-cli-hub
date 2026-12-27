'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:390,height:780}});
  await p.goto(app.url);
  await p.waitForFunction(()=>booted&&state.terms.length===2);
  const report=await p.evaluate(async()=>{
   const orig=api,pause=Promise.withResolvers();
   let hidden=false,reads=0,posts=0,cancelled=0,delay=false;
   const visible=async value=>{
    hidden=!value;
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(requestAnimationFrame);
   };
   Object.defineProperty(document,'hidden',{get:()=>hidden});
   api=async(path,opts)=>{
    if(path==='/api/term/send'){
     posts++;await pause.promise;
     return {ok:true};
    }
    if(path.startsWith('/api/term/read?')){
     reads++;
     if(delay)await new Promise(r=>opts.signal.addEventListener('abort',()=>{cancelled++;r()}));
     const id=new URL(path,location).searchParams.get('id');
     return {id,ok:true,lines:['working']};
    }
    return orig(path,opts);
   };
   const get=s=>document.querySelector(s);
   await window.openCompareDrawer();
   const initial=reads;
   delay=true;
   get('[data-cmp-refresh]').click();
   await visible(false);
   get('[data-cmp-refresh]').click();
   const stopped=reads;
   delay=false;
   await visible(true);
   const resumed=reads;
   get('[data-cmp-prompt]').value='compare';
   get('[data-cmp-send]').click();
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
   pause.resolve();
   await new Promise(requestAnimationFrame);
   await visible(true);
   api=orig;
   return {initial,stopped,resumed,reads,posts,cancelled,closed:!get('[data-cmp-root]')};
  });
  console.log(report);
  assert.deepEqual(report,{initial:2,stopped:4,resumed:6,reads:6,posts:2,cancelled:2,closed:true});
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
