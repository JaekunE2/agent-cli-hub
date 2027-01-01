'use strict';
const a=require('node:assert/strict');
module.exports=async(page,form,model,width)=>{
  const refresh=async()=>{
    await page.evaluate(()=>openProject('fixture','board'));
    await page.waitForFunction(()=>state.projects.find(p=>p.id==='fixture')?.summaryOnly===undefined);
  };
  const submit=async(path,method)=>{
    const pending=page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()===method,{timeout:6500});
    await form.locator('.dlg-foot .primary').click();
    const r=await pending;
    const j=await r.json();
    a.equal(r.status(),200);
    await form.waitFor({state:'hidden'});
    return j;
  };
  const choose=async root=>{
    await root.locator('[name=modelPick]').selectOption(model);
    await root.locator('[name=fastMode]').check();
  };
  await page.evaluate(()=>taskForm(state.projects.find(p=>p.id==='fixture')));
  await form.locator('[data-task-options] summary').click();
  await form.locator('[name=title]').fill('Quick '+width);
  await form.locator('[name=agent]').selectOption('codex');
  await choose(form);
  const t=await submit('/api/projects','POST');
  a.equal(t.project.tasks.at(-1).serviceTier,'fast');
  await refresh();
  await page.evaluate(()=>projectReviewSettingsForm(state.projects.find(p=>p.id==='fixture')));
  await form.locator('[name=reviewSource]').selectOption('custom');
  const row=form.locator('[data-review-primary]');
  if(!await row.locator('[name=modelPick]').isVisible())await row.locator('summary').click();
  await choose(row);
  const r=await submit('/api/projects','POST');
  a.equal(r.project.reviewSettings.target.serviceTier,'fast');
  await refresh();
  await page.evaluate(()=>projectLeaderSettingsForm(state.projects.find(p=>p.id==='fixture'),null,()=>{},true));
  await form.locator('[name=agent]').selectOption('codex');
  await choose(form);
  const l=await submit('/api/projects/leader','PUT');
  a.equal(l.settings.serviceTier,'fast');
  console.log('PASS',width,'task, reviewer and leader Fast settings');
};
