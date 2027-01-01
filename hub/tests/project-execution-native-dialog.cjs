'use strict';
const a=require('node:assert/strict');
module.exports=async(page,mobile,id)=>{
  const dialog=page.locator('.pj-dialog[open]'),section=dialog.locator('[data-project-execution]');
  const row=key=>section.locator('[data-target='+key+']');
  const field=(key,name)=>row(key).locator('[name='+name+']');
  const use=el=>mobile?el.tap():el.press('Enter');
  const submit=dialog.locator('.dlg-foot .primary');
  const advanced=dialog.locator('.pj-project-options > summary');
  async function edit(expand=true){
    await page.evaluate(id=>openProject(id,'design'),id);
    await page.waitForFunction(id=>state.projects.some(p=>p.id===id&&!p.summaryOnly),id);
    await use(page.locator('#projectEdit'));
    await dialog.locator('[name=name]').waitFor();
    if(expand){
      await use(advanced);
      await use(section.locator('summary'));
      a.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&
        document.documentElement.scrollWidth<=innerWidth+1));
    }
  }
  async function save(){
    const invalid=await section.locator('select:invalid').evaluateAll(fields=>fields.map(el=>el.closest('[data-target]').dataset.target+'.'+el.name));
    a.deepEqual(invalid,[],'Unexpected required fields: '+invalid.join(', '));
    const done=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/projects'&&r.request().method()==='POST');
    await use(submit);
    const response=await done;
    a.equal(response.status(),200);
    const {project}=await response.json();
    await dialog.waitFor({state:'hidden'});
    await page.waitForFunction(({id,revision})=>state.projects.some(p=>p.id===id&&p.revision===revision),project);
  }
  async function cancel(){
    if(mobile)await use(dialog.locator('.dlg-foot [data-cancel]'));
    else await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
  }
  async function blocked(key,name){
    a.ok(await field(key,name).evaluate(el=>el.required&&!el.validity.valid),key+' '+name);
    await use(submit);
    a.ok(await dialog.isVisible());
  }
  return {page,dialog,section,field,edit,save,cancel,blocked};
};
