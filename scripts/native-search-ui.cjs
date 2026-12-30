'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const file=fs.readFileSync('hub/public/app.js','utf8');
const src=file.slice(file.indexOf('let lastSearchCounts;'),file.indexOf('// ---------- Instant Command Palette'));
a(src.includes('function searchBatch')&&src.includes('function viewSearch'));
function setup(){
  const $=s=>document.querySelector(s),esc=String,hl=String,ago=()=>'',agentBadge=()=>'',sessionLabel=s=>s.title;
  const setBar=s=>$('#bar').innerHTML=s,viewGen=1,ICO={},termsOf=()=>[],branchTagHTML=()=>'',displayAgent=()=>'',providerName=()=>'';
  const state={sel:{},live:[],search:{q:'proof',role:'all',cwd:'',screens:true}};
  window.calls=[];
  async function api(url){
    const q=new URL(url,'http://localhost').searchParams, i=Number(q.get('cursor'));
    calls.push([i,q.get('screens'),q.get('order')]);
    return {sessions:i===0?[]:[{sessionId:String(i),title:'proof '+i,total:3,hits:[1,2,3].map(n=>({i:n,role:'user',snippet:'abc'}))}],
      screens:[],ms:4,ready:i===2,progress:{order:'page123',done:i+1,total:3,cursor:i===2?null:i+1}};
  }
}
async function run(){
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    for(const width of [360,1280]){
      const page=await browser.newPage({viewport:{width,height:740}});
      page.setDefaultTimeout(7500);
      page.on('pageerror',e=>console.error(e.message));
      await page.route('**/*',r=>r.abort());
      const styles=['styles.css','components.css'].map(n=>fs.readFileSync('hub/public/'+n,'utf8')).join('\n');
      await page.setContent('<style>'+styles+'</style><div id="bar"></div><div id="view"></div>');
      await page.addScriptTag({content:setup.toString().split('\n').slice(1,-1).join('\n')+'\n'+src+'\nviewSearch();'});
      const btn=page.locator('[data-continue-search]');
      await btn.waitFor();
      await page.locator('details.search-more summary').first().click();
      await btn.click();
      await page.locator('.rh[data-sid="2"]').waitFor();
      a.equal(await page.locator('details.search-more[open]').count(),1);
      a.equal(await btn.count(),0);
      a.deepEqual(await page.evaluate(()=>window.calls),[[0,'1',null],[1,'0','page123'],[2,'0','page123']]);
      a.equal(await page.locator('.rh').count(),2);
      await page.close();
    }
    console.log('PASS native search continue 360/1280, retained details, no repeated terminal read');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});

