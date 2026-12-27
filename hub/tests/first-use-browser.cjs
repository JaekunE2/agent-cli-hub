'use strict';
const assert=require('node:assert/strict');
const { chromium }=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
 const empty={'/api/overview':{terms:[],consoles:[],live:[]},'/api/recent':{sessions:[]},
   '/api/apps':{apps:[]},'/api/schedules':{items:[],capabilities:{cli:[]}}};
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
   if (!empty[url.pathname]) return;
   res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(empty[url.pathname]));return true;
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [320,390,1366]){
   const p=await b.newPage({viewport:{width,height:775}}),errors=[];
   p.on('pageerror',e=>errors.push(e.stack));p.setDefaultTimeout(4500);
   await p.route('**/*',rt=>new URL(rt.request().url()).origin===app.url?rt.continue():rt.abort());
   await p.goto(app.url+'/#home');
   await p.click('[data-hfirst] [data-hnav="terms-recent"]');
   await p.click('[data-terms-tab="active"]');
   assert.equal(await p.locator('[data-tview-filt]').count(),0);
   await p.click('[data-tfirst] button');await p.waitForSelector('#nCwd',{state:'attached'});
   await p.keyboard.press('Escape');
   const go=kind=>p.evaluate(kind=>select({kind}),kind);
   await go('search');
   await p.click('.search-extra summary');await p.fill('#sCwd','demo');await p.click('#sAuto');
   assert.equal(await p.innerText('.search-extra summary span'),'2');
   await p.click('#resetSearch');assert.equal(await p.inputValue('#sCwd'),'');
   await go('apps');
   await p.click('#btnEmptyStore');await p.waitForSelector('#ast');
   await go('calendar');
   const date=p.locator('[data-cal-day]').nth(12),day=await date.getAttribute('data-cal-day');
   await date.click();await p.click('.cal-first [data-cal=addev]');
   assert.equal(await p.inputValue('#ceD'),day);await p.keyboard.press('Escape');
   await go('projects');
   await p.click('#firstProject');
   assert.equal(await p.getByRole('dialog',{name:'프로젝트 만들기'}).count(),1);
   assert.deepEqual(errors,[]);console.log('PASS first use',width);
   await p.close();
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
