'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture=require('./browser-fixture');
const nodes=Array.from({length:19},(_,i)=>({id:String(i),name:'item'+i+'.js',relPath:'dir/item'+i+'.js',layer:i<18?'ui':'test',lines:10,summary:'模块',importedBy:[],imports:[],endpoints:[],calls:[],issues:[]}));
(async()=>{
 const app=await fixture({list:()=>[],hidden:()=>new Set()});
 const browser=await chromium.launch({args:['--disable-gpu']});
 const fp={exists:true,nodes,edges:[{from:'0',to:'18'}],rootDir:'D:/folder',parts:[],stats:{files:19,lines:190}};
 try{
  for(const width of [320,390,1280]){
   const p=await browser.newPage({viewport:{width,height:800}});
   p.setDefaultTimeout(3800);
   await p.route('**/api/projects/floorplan?*',r=>r.fulfill({json:{floorplan:fp}}));
   await p.goto(app.url);
   await p.evaluate(()=>renderStandaloneFloorplan('D:/folder',viewGen));
   await p.click('[data-fm-sub=diagram]');
   const count=()=>p.locator('[data-fm-map-node]').count();
   assert.equal(await count(),4);
   await p.click('[data-fm-map-scope=all]');
   assert.equal(await count(),19);
   await p.click('[data-fm-map-node="0"]');
   await p.click('.fm-relations summary');
   await p.click('[data-fm-relative="18"]');
   await p.locator('[data-fm-map-node="18"][aria-pressed=true]').waitFor();
   await p.fill('#fmMapSearchIn','item17');
   await p.waitForFunction(()=>document.querySelectorAll('[data-fm-map-node]').length===1);
   for(const [data,msg] of [[null,'점검 미실행'],[{error:'test'},'점검 실패'],[{issues:[],score:80},'발견 0건']]){
    fp.health=data;
    await p.click('#fmRescan');
    await p.click('[data-fm-sub=health]');
    await p.locator('.fm-health').getByText(new RegExp(msg)).first().waitFor();
    if(!data?.score)assert.doesNotMatch(await p.locator('.fm-health').innerText(),/100점/);
   }
   console.log('PASS floorplan',width);
   await p.close();
  }
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
