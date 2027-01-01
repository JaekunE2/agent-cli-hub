'use strict';
const a=require('node:assert/strict');
module.exports=async function dialog(p,id,mobile){
  const form=p.locator('.pj-dialog[open]'),card=p.locator('.pj-board [data-task]');
  const field=name=>form.locator('[name='+name+']');
  const use=locator=>mobile?locator.tap():locator.press('Enter');
  const submit=form.locator('.dlg-foot .primary');
  const board=()=>p.evaluate(id=>openProject(id,'board'),id);
  const checkWidth=async()=>{
    a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    a.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  };
  async function options(){
    const summary=form.locator('[data-task-options] > summary');
    if(!mobile){
      await summary.focus();
      await p.keyboard.press('Tab');
      await p.keyboard.press('Shift+Tab');
      a.ok(await summary.evaluate(el=>el.matches(':focus-visible')));
    }
    await use(summary);
    await field('executionMode').waitFor();
    await checkWidth();
  }
  async function edit(title,api){
    await p.reload({waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>typeof booted!=='undefined'&&booted);
    await board();
    const button=card.locator('[data-edit]');
    a.equal(await button.innerText(),title);
    if(api)await card.locator('.badge').filter({hasText:api.model}).waitFor();
    await use(button);
    a.equal(await p.locator('[data-drw-start]').innerText(),api?'API 작업 시작':'메인 터미널 시작');
    await use(p.locator('[data-drw-edit]'));
    await options();
    a.equal(await field('executionMode').inputValue(),api?.agent||'cli');
    a.equal(await field('title').inputValue(),title);
  }
  async function create(){
    await use(p.locator('#projectAdd'));
    await field('title').fill('합성 카드');
    await field('detail').fill('합성 검증');
    await options();
  }
  async function save(){
    await checkWidth();
    const saved=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/projects'&&r.request().method()==='POST');
    await use(submit);
    a.equal((await saved).status(),200);
    await form.waitFor({state:'hidden'});
  }
  async function cancel(escape=false){
    if(escape)await p.keyboard.press('Escape');
    else await use(form.locator('.dlg-foot [data-cancel]'));
    await form.waitFor({state:'hidden'});
  }
  await board();
  return {p,form,field,submit,edit,create,save,cancel};
};
