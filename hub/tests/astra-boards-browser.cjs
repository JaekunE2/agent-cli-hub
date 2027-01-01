'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const run=require('./phase-fixture.cjs');
const seed=require('./astra-boards-seed.cjs');
const contrast=require('./theme-contrast.cjs');
const {audit,exercise}=require('./astra-boards-check.cjs');
const views={board:'.pj-task',design:'.pj-row',schedules:'.schedule-card',calendar:'.cgrid'};
const failures=[];
async function test({open}){
  for(const width of [1280,390]){
    const p=await open(width,page=>page.setDefaultNavigationTimeout(30000),width===390);
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.locator('#hubSplash').waitFor({state:'detached'});
    assert.equal(await p.getAttribute('html','lang'),process.env.ACH_LANG);
    for(const [mode,selector] of Object.entries(views)){
      await p.evaluate(x=>['design','board'].includes(x)?openProject('sample',x):select({kind:x}),mode);
      await p.locator(selector).first().waitFor();
      await p.locator('.toast-item').first().waitFor({state:'hidden'});
      if(mode==='calendar'){
        await p.evaluate(()=>{CAL.month=new Date(2027,0,1);CAL.day='2027-01-13';paintCalendar()});
        await p.locator('.cal-selected [data-cit=event]').waitFor();
      }
      for(const theme of ['light','dark','black','neural','matrix']){
        await p.evaluate(t=>applyTheme(t,{remote:true}),theme);
        assert.equal(await p.getAttribute('html','data-theme'),theme);
        await p.evaluate(()=>document.fonts.ready.then(()=>true));
        await p.waitForTimeout(240);
        const id=[process.env.ACH_LANG,width,mode,theme].join('-');
        if(process.env.HUB_THEME_SHOTS==='1'){
          const dir='dist/qa/astra-boards';
          fs.mkdirSync(dir,{recursive:true});
          await p.screenshot({path:dir+'/'+id+'.png',animations:'disabled'});
        }
        if(mode==='calendar'&&theme==='neural')await p.evaluate(require('./astra-boards-neural.cjs'));
        const png=await p.screenshot({animations:'disabled',
          style:'* { -webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important }'});
        const {min,fail,count,overflow}=await p.evaluate(contrast,png.toString('base64'));
        const layout=await p.evaluate(audit);
        if(overflow||count<6||fail.length||layout.length){
          failures.push(id);
          console.log(id,JSON.stringify({min,fail:fail.slice(0,5),layout,overflow}));
        }
      }
      await exercise(p,mode,width);
    }
    await p.close();
    console.log(process.env.ACH_LANG,width,'checked 4 views × 5 themes');
  }
}
(async()=>{
  for(const lang of ['ko','en']){
    process.env.ACH_LANG=lang;
    await run(seed,test,{schedules:true});
  }
  assert.deepEqual(failures,[]);
  console.log('PASS projects, schedules and calendar');
})().catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
