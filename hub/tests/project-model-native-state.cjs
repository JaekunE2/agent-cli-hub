'use strict';
const a=require('node:assert/strict');
module.exports=({page,dialog,api,field,auto,fast,model,effort,press})=>{
  let id='',revision=0;
  const writes=[];
  page.on('request',r=>{
    if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/projects')writes.push(r.postDataJSON());
  });
  async function mode(on){
    a.equal(await auto.isChecked(),on);
    a.equal(await dialog.locator('[data-manual-model]').isVisible(),!on);
    a.equal(await dialog.locator('[data-auto-hint]').isVisible(),on);
    if(on)a.match(await dialog.locator('[data-pj-summary]').innerText(),/자동|auto/i);
    a.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  }
  async function manual(tier=false,level='high',choice='fast-demo'){
    await mode(false);
    a.equal(await model.inputValue(),choice);
    a.equal(await field('model').inputValue(),choice);
    a.equal(await effort.inputValue(),level);
    a.equal(await fast.isChecked(),tier);
    const [e,f]=await Promise.all([effort.boundingBox(),fast.boundingBox()]);
    if(f)a.ok(f.y-e.y-e.height>=6,'Fast gap');
    a.equal(await field('account').inputValue(),'qa');
  }
  const read=async()=>(await api('projects?board='+id)).projects;
  async function save(on,tier,level='high',choice='fast-demo'){
    const before=writes.length;
    const [res]=await Promise.all([
      page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/projects'),
      press(dialog.locator('.dlg-foot .primary'))]);
    a.equal(res.status(),200);
    const {project}=await res.json();
    await dialog.waitFor({state:'detached'});
    a.equal(writes.length,before+1);
    if(id)a.equal(project.id,id);else id=project.id;
    a.ok(project.revision>revision);
    revision=project.revision;
    const [saved]=await read();
    a.equal(saved.revision,revision);
    for(const row of [writes.at(-1),project,saved]){
      a.deepEqual([row.agent,row.account,row.autoModel,row.model,row.effort,row.serviceTier],
        ['codex','qa',on,choice,level,tier]);
    }
  }
  async function cancel(esc){
    const before=writes.length;
    if(esc)await page.keyboard.press('Escape');else await press(dialog.locator('.dlg-foot [data-cancel]'));
    await dialog.waitFor({state:'detached'});
    a.equal(writes.length,before);
    if(id)a.equal((await read())[0].revision,revision);else a.equal((await api('projects')).projects.length,0);
  }
  async function reject(){
    const route='**/api/projects';
    const fail=r=>r.request().method()==='POST'?r.fulfill({json:{error:'QA draft rejected'}}):r.fallback();
    await page.route(route,fail);
    await press(dialog.locator('.dlg-foot .primary'));
    await dialog.locator('[role=alert]').filter({hasText:'QA draft rejected'}).waitFor();
    await page.unroute(route,fail);
    a.equal((await read())[0].revision,revision);
    a.ok(await dialog.locator('.dlg-foot .primary').isEnabled());
  }
  return {mode,manual,save,cancel,reject};
};
