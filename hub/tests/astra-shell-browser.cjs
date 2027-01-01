'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const contrast=require('./theme-contrast.cjs'),bounds=require('./header-bounds.cjs');
const phase=require('./phase-fixture.cjs');
function seed(dir){
  const {id,cli}=require('../../scripts/native-history-data.cjs')(dir,true);
  const source=fs.readFileSync(cli,'utf8').replace('작업 요청','라이브러리 '.repeat(15)+'QA');
  for(let i=1;i<=12;i++)fs.writeFileSync(cli.replace(id(1),id(i)),source);
}
async function check(p){
  const png=await p.screenshot({animations:'disabled',
    style:'*{-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}'});
  const r=await p.evaluate(contrast,png.toString('base64'));
  a.ok(r.count>8);a.deepEqual(r.fail,[]);a.equal(r.overflow,0);
  return r.min;
}
async function setup(p){
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.route(/\/api\/gpu(?:\?|$)/,r=>r.fulfill({json:{gpus:[{index:0,util:54,usedMB:2400,totalMB:12288}],waiting:[]}}));
}
phase(seed,async({open})=>{
  for(const w of [1280,390]){
    const mobile=w<760;
    const p=await open(w,setup,mobile);
    await p.evaluate(()=>select({kind:'home'}));
    await p.locator('#hubSplash').waitFor({state:'detached'});
    await p.waitForFunction(()=>state.recent?.length===12&&!!state.homeSchedules);
    for(const t of ['light','dark','black','neural','matrix']){
      await p.evaluate(t=>applyTheme(t,{remote:true}),t);
      await p.evaluate(()=>document.fonts.ready);
      await p.waitForTimeout(250);
      a.equal(await p.locator('html').getAttribute('data-theme'),t);
      a.deepEqual(await p.evaluate(bounds),[]);
      a.ok(await p.locator('.schedule-empty').evaluate(el=>{
        const text=el.querySelector('.empty').getBoundingClientRect();
        return el.querySelector('.sheet-hd').getBoundingClientRect().bottom<=text.top;
      }));
      const home=await check(p);
      const shot=state=>p.screenshot({path:'dist/qa/astra-shell/'+[process.env.ACH_LANG,w,t,state].join('-')+'.png'});
      if(process.env.HUB_THEME_SHOTS==='1')await shot('home');
      if(mobile)await p.tap('#btnMenu');
      await p.evaluate(()=>{
        document.activeElement.blur();
        state.attention=Array.from({length:50},(_,i)=>({kind:'project',id:'qa'+i,reason:'QA'}));
        renderSide();HUB_OPS.syncInboxBadge();
      });
      await p.waitForTimeout(210);
      a.ok(await p.locator('#side .snav-lbl').evaluateAll(labels=>labels.every(e=>e.scrollWidth<=e.clientWidth)));
      a.equal(await p.textContent('.ops-inbox-dot'),'9+');
      console.log(w,t,home,await check(p));
      if(process.env.HUB_THEME_SHOTS==='1')await shot('side');
      if(mobile)await p.press('#brandHome','Escape');
      await p.evaluate(()=>{state.attention=[];renderSide();HUB_OPS.syncInboxBadge()});
    }
    await require('./astra-shell-actions.cjs')(p,mobile);
    await require('./astra-shell-home.cjs')(p,mobile);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
