'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
function seed(dir){
  process.env.CCD_USAGE_DIR=dir;
  const home=path.join(dir,'.codex'),cwd=path.join(dir,'work');
  fs.mkdirSync(cwd);
  fs.mkdirSync(home);
  const levels=['low','high'].map(effort=>({effort}));
  const models=['fast-demo','plain-demo'].map((slug,i)=>({slug,visibility:'list',
    additional_speed_tiers:i?[]:['fast'],supported_reasoning_levels:levels}));
  fs.writeFileSync(home+'/models_cache.json',JSON.stringify({models}));
  return cwd;
}
async function editor({open,server,data},width){
  const mobile=width===390;
  const page=await open(width,async p=>{
    await p.route('**/api/fs/**',r=>r.fulfill({json:{targetInfo:{exists:true,fileCount:0}}}));
    await p.route('**/api/projects/accounts?*',r=>r.fulfill({json:{accounts:[{id:'qa',label:'QA'}]}}));
  },mobile);
  const api=async s=>(await server.api(s)).json();
  a.equal((await api('overview')).features.projectAutoModel,true);
  await page.evaluate(()=>select({kind:'projects'}));
  const dialog=page.locator('dialog.pj-dialog[open]');
  const field=n=>dialog.locator('[name='+n+']').first();
  const auto=field('autoModel'),model=field('modelPick'),fast=field('fastMode'),effort=field('effort');
  const press=el=>mobile?el.tap():el.press('Enter');
  async function options(){
    const last=await field('planFirst').evaluate(e=>{
      const text=e.nextElementSibling.firstChild;
      if(!text.data.endsWith('요청'))return 1;
      const range=new Range();
      range.setStart(text,text.length-2);
      range.setEnd(text,text.length);
      return range.getClientRects().length;
    });
    a.equal(last,1,'Keep final word on a single line');
    await press(dialog.locator('.pj-project-options > summary'));
    await field('account').locator('option[value=qa]').waitFor({state:'attached'});
    await model.locator('option[value=fast-demo]').waitFor({state:'attached'});
    a.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&document.body.scrollWidth<=innerWidth));
  }
  async function create(){
    await press(page.locator('#firstProject'));
    await field('cwd').fill(data);
    await field('name').fill('QA '+width);
    await field('goal').fill('Fixture');
    await options();
  }
  async function edit(){
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>booted);
    await press(page.locator('#projectMore'));
    await page.getByRole('menuitem',{name:/목표 · 설계 수정|Edit goal & plan/}).click();
    await options();
  }
  const toggle=()=>mobile?auto.tap():auto.press('Space');
  return {page,dialog,field,auto,model,fast,effort,api,create,edit,toggle,press};
}
module.exports={seed,editor};
