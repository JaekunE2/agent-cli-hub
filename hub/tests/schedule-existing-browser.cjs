'use strict';
const a=require('node:assert/strict');
const widths=[1280,390];
const seed=require('./schedule-existing-seed.cjs');
async function test({open,server,dir}){
  for(const width of widths){
    const p=await open(width),en=process.env.ACH_LANG==='en';
    a.equal(await p.locator('html').getAttribute('lang'),en?'en':'ko');
    const item=id=>p.locator('li.schedule-card').filter({has:p.locator('[data-id="'+id+'"]')});
    const field=n=>p.locator('.sch-editor [name="'+n+'"]');
    const action=(id,n)=>item(id).locator('[data-schedule-action="'+n+'"]');
    const fit=el=>el.scrollWidth<=el.clientWidth&&document.body.scrollWidth<=innerWidth;
    const save=p.locator('[data-schedule-save]');
    await p.evaluate(()=>select({kind:'schedules'}));
    await action('app','edit').press('Enter');
    a.equal(await field('appActionId').inputValue(),'report');
    await field('name').fill('Report '+width);
    await save.press('Enter');
    await item('app').getByRole('heading',{name:'Report '+width}).waitFor();
    a.ok(await action('app','hold').isVisible());
    await action('app','history').press('Enter');
    const details=p.locator('.schedule-runs .sch-run-details');
    await details.locator('summary').press('Enter');
    a.match(await p.locator('.schedule-runs .sch-issue').innerText(),en?/usage limit/i:/한도/);
    a.match(await details.innerText(),/APP_FAILED/);
    a.doesNotMatch(await p.locator('.schedule-runs').textContent(),/private-marker/);
    await p.keyboard.press('Escape');
    const ctx={p,field,action,item,width,fit,server,save,dir,en};
    await require('./schedule-existing-review.cjs')(ctx);
    await require('./schedule-existing-session.cjs')(ctx);
    await require('./schedule-existing-guidance.cjs')(ctx);
    console.log('PASS',process.env.ACH_LANG,width,'app controls, prior settings, explicit migration, live targets and keyboard navigation');
  }
}
(async()=>{
  const langs=['ko','en'].includes(process.env.ACH_LANG)?[process.env.ACH_LANG]:['ko','en'];
  for(const lang of langs){
    process.env.ACH_LANG=lang;
    await require('./phase-fixture.cjs')(dir=>seed(dir,widths),test,{schedules:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
