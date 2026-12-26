'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const prefs={vfx:'subtle',alertCue:'important',theme:'dark',style:'sakuga',motion:'soft',
   topRightApp:'none',dailyTokenBudget:5000000,dormantHours:6,sideStaleDays:30,navEffect:'full',updatedAt:11};
 let gets=0;
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
  if(u.pathname!=='/api/ui-prefs')return;
  gets++;
  res.end(JSON.stringify({prefs,themes:['light','matrix']}));return true;
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [1280,390]){
   const p=await b.newPage({viewport:{width,height:830},isMobile:width<600,hasTouch:width<600});
   p.setDefaultTimeout(6000);
   await p.goto(app.url+'/?open='+(width<600?'t:2&tab=chat':'appearance'));
   await p.waitForFunction(()=>booted&&document.documentElement.dataset.vfx==='subtle');
   await p.evaluate(()=>window.__hubSyncUiPrefs());
   if(width>600)assert.deepEqual(await p.evaluate(()=>['dailyTokenBudget','dormantHours','sideStaleDays']
    .map(id=>document.getElementById(id).value)),['5000000','6','30']);
   gets=0;
   const report=await p.evaluate(async()=>{
    let writes=0,frames=0;
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
     if(/^ach-(vfx|motion|alert-cue|top-right-app|daily-token-budget|dormant-hours|side-stale-days)$/.test(k))writes++;
     return set.call(this,k,v);
    };
    const sync=syncOneFrameVisuals;
    syncOneFrameVisuals=frame=>{frames++;sync(frame)};
    for(let i=0;i<3;i++)await Promise.all(Array.from({length:8},()=>window.__hubSyncUiPrefs()));
    const unchanged=[writes,frames];
    applyRemoteUiPrefs({vfx:'off',motion:'off',alertCue:'off',theme:'light',navEffect:'ink',updatedAt:22});
    return {unchanged,frames,motion:document.documentElement.dataset.motion};
   });
   assert.deepEqual(report,{unchanged:[0,0],frames:1,motion:'off'});
   assert.equal(gets,3);
   await p.close();
   console.log('PASS quiet UI sync, one frame update and batched reads',width);
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
