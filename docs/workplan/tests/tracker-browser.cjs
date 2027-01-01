'use strict';
const a=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../../../hub/node_modules/playwright');
const url=pathToFileURL(path.resolve(__dirname,'../tracker.html')).href;
const plan=new URL('plan-state.js',url).href;
async function check(browser,width){
  const p=await browser.newPage({viewport:{width,height:width===390?844:900},hasTouch:width===390,
    isMobile:width===390,serviceWorkers:'block',acceptDownloads:false});
  const errors=[],q=s=>p.locator(s);
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>errors.push(e.name));
  p.on('console',m=>{if(m.type()==='error')errors.push('console.error')});
  await p.route('**/*',r=>{
    if([url,plan].includes(r.request().url().split('?')[0]))return r.continue();
    errors.push('Unexpected request');return r.abort();
  });
  await p.goto(url);
  const items=await p.evaluate(()=>WORKPLAN_STATE.items.map(({id,progress,status,track,group,wave})=>
    ({id,progress,status,track,group,wave})));
  const active=items.filter(i=>i.status!=='deferred');
  const passed=active.filter(i=>i.status==='verified_pass').length;
  const rate=100*passed/active.length;
  const avg=active.reduce((sum,i)=>sum+i.progress,0)/active.length;
  const checkRates=async(delta=0,change=0)=>{
    for(const [title,n] of [['검증 통과율',rate+100*change/active.length],['평균 작업 진행률',avg+delta/active.length]]){
      const shown=await q('#kpiBar .kpi').filter({hasText:title}).locator('.val').innerText();
      a.ok(shown.endsWith('%')&&Math.abs(parseFloat(shown)-n)<.00501,title+' '+shown+' vs '+n);
    }
  };
  const fit=async()=>a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const ctx={a,p,q,items,fit,checkRates,plan,row:items.find(i=>i.id===60)};
  await checkRates();
  await q('[data-theme-set=dark]').click();
  a.equal(await q('[data-theme-set=dark]').getAttribute('aria-pressed'),'true');
  a.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).colorScheme),'dark');
  await fit();
  await require('./tracker-waves.cjs')(ctx,width);
  await require('./tracker-filters.cjs')(ctx);
  await require('./tracker-verdict.cjs')(ctx);
  await fit();
  a.deepEqual(errors,[]);
  console.log('PASS tracker',width,'verified',passed,active.length,'average',avg);
  await p.close();
}
(async()=>{
  const browser=await chromium.launch({headless:true,args:['--disable-gpu','--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND']});
  try{for(const width of [390,1280])await check(browser,width)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
