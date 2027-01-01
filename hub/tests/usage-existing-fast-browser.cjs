'use strict';
const a=require('node:assert/strict');
module.exports=async(open,model,plain)=>{
  for(const width of [1280,390]){
    const page=await open(width);
    await page.waitForFunction(()=>state.projects.some(p=>p.id==='fixture'));
    await page.evaluate(()=>openProject('fixture','board'));
    const form=page.locator('.pj-dialog[open]');
    const edit=async()=>{
      await page.waitForFunction(()=>state.projects.find(p=>p.id==='fixture').summaryOnly!==true);
      await page.evaluate(()=>projectForm(state.projects.find(p=>p.id==='fixture')));
      await form.locator('.pj-project-options > summary').press('Enter');
      await form.locator('[data-project-execution] summary').press('Enter');
    };
    const save=async()=>{
      const pending=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/projects'&&r.request().method()==='POST');
      await form.locator('.dlg-foot .primary').click();
      const r=await pending;
      a.equal(r.status(),200);
      const {project}=await r.json();
      await form.waitFor({state:'hidden'});
      await page.waitForFunction(rev=>state.projects.find(p=>p.id==='fixture').revision===rev&&!state.projects.find(p=>p.id==='fixture').summaryOnly,project.revision);
      return project;
    };
    const main=form.locator('.pj-project-options'),card=form.locator('[data-project-execution] [data-target=card]');
    await edit();
    for(const row of [main,card]){
      await row.locator('[name=modelPick]').first().selectOption(model);
      await row.locator('[name=fastMode]').first().check();
    }
    const saved=await save();
    a.deepEqual([saved.serviceTier,saved.execution.card.serviceTier],['fast','fast']);
    await edit();
    for(const row of [main,card]){
      const pick=row.locator('[name=modelPick]').first(),check=row.locator('[name=fastMode]').first();
      await pick.locator('option[value=fixture-plain]').waitFor({state:'attached'});
      a.equal(await pick.inputValue(),model);
      a.ok(await check.isChecked());
      await pick.selectOption(plain);
      a.ok(await check.isHidden()&&await check.isDisabled()&&!await check.isChecked());
    }
    a.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const cleared=await save();
    a.deepEqual([cleared.serviceTier,cleared.execution.card.serviceTier],[undefined,undefined]);
    console.log('PASS',width,'Codex project and new-card Fast save, reopen and unsupported model');
    await require('./usage-existing-fast-forms.cjs')(page,form,model,width);
  }
};
