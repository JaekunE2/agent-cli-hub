'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const terms=Array.from({length:30},(_,i)=>({agent:['codex','claude','agy'][i%3],id:String(i+1),startedAt:i+101,
  sessionId:'fixture-'+i,title:'project-'.repeat(22)+i,exited:null,status:'idle'}));
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
  if(u.pathname!=='/api/overview')return;
  res.end(JSON.stringify({terms,live:[],consoles:[]}));return true;
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [320,390,1280]){
   const p=await b.newPage({viewport:{width,height:650},hasTouch:width<600,isMobile:width<600});
   p.setDefaultTimeout(5000);
   await p.addInitScript(()=>{
    localStorage.setItem('ach-style','sakuga');
    localStorage.setItem('ach-motion','off');
   });
   await p.goto(app.url);
   await p.waitForFunction(()=>booted&&state.terms.length===30);
   await p.evaluate(()=>window.openCompareDrawer());
   await p.waitForSelector('[data-cmp-grid] pre');
   const report=await p.evaluate(()=>{
    const q=k=>document.querySelector(k),picks=q('[data-cmp-picks]');
    const send=q('[data-cmp-send]').getBoundingClientRect(),focus=q('[data-cmp-prompt]').getBoundingClientRect();
    const header=q('.drw-head h2'),body=q('.drw-body');
    return {visible:send.bottom<innerHeight&&focus.bottom<=send.top,
     scroll:picks.scrollHeight>picks.clientHeight,
     overflow:body.scrollWidth-body.clientWidth,
     title:header.scrollWidth<=header.clientWidth+1,
     cards:document.querySelectorAll('[data-cmp-grid] pre').length};
   });
   console.log(width,report);
   assert.deepEqual(report,{visible:true,scroll:true,overflow:0,title:true,cards:3});
   await p.close();
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
