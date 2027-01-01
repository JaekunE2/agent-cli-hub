'use strict';
module.exports=async({p,board,a,ready,width})=>{
  const title=p.locator('[data-task=one] .pj-title');
  await title.click();
  await p.locator('[data-drw-edit]').click();
  const form=p.locator('.pj-dialog[open]');
  const show=async name=>{
    const field=form.locator('[name='+name+']');
    if(!await field.isVisible())await field.locator('xpath=ancestor::details[1]/summary').press('Enter');
    return field;
  };
  const paths=['src/search.js','tests/search.js'];
  const checks=['[src/search.js] 필터 초기화','검색어를 지우면 전체 목록'];
  await (await show('writePaths')).fill(paths.join('\n'));
  await (await show('checks')).fill(checks.join('\n'));
  const button=form.getByRole('button',{name:'저장',exact:true});
  const readOnly=form.locator('[name=readOnlyTask]');
  await readOnly.check();
  const previous=await board();
  await button.click();
  await form.getByText('읽기 전용 작업은 담당 파일·폴더를 비워 주세요.').waitFor();
  a.equal((await board()).revision,previous.revision);
  await readOnly.uncheck();
  let saved;
  const save=async()=>{
    await button.click();
    await form.waitFor({state:'hidden'});
    saved=await board();
  };
  await save();
  const task=saved.tasks.find(t=>t.id==='one');
  a.deepEqual(task.checks,checks);
  a.deepEqual(task.writePaths,paths);
  if(width===1280){
    await require('./project-option-assertions.cjs')(p,form,save,{list:()=>[saved]},a);
    await p.keyboard.press('Escape');
  }else{
    await p.reload();await ready();
    await p.locator('[data-task=one] .pj-checks summary').press('Enter');
    await p.getByText(checks[1]).first().waitFor();
    a.equal((await board()).nativeChecks,true);
  }
};
