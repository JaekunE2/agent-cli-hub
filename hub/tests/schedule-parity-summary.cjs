'use strict';
const a=require('node:assert/strict');
module.exports=async({page:p,editor,use,field:f,save,close,fit,width,dir,support,en})=>{
  // Provide a synthetic live term to the existing project picker only. Never send to it.
  await p.evaluate(({support,dir})=>{
    const prior=state.terms;
    const project={id:'demo',name:'Demo',cwd:dir,versions:[{number:'1'},{number:'2'}],
      tasks:[{id:'task',version:'1',title:'test'}],sessionIds:['q']};
    try{
      state.projects=[project];
      state.terms=[{id:'fake',sessionId:'q',title:'sample',agent:'codex',exited:null,cwd:dir,
        projectTask:{projectId:'demo',taskId:'task'}}];
      openScheduleForm({projects:[project],capabilities:support.cli,support,activateOnSave:true});
    }finally{state.terms=prior}
  },{support,dir});
  await f('name').fill('Check');
  await use(p.locator('[data-sch-mode=project]'));
  await f('projectId').selectOption('demo');
  await f('projectMode').selectOption('both');
  await f('version').selectOption('1');
  await f('taskId').selectOption('task');
  await f('projectSessionPick').selectOption(JSON.stringify(['fake','q']));
  await f('version').selectOption('2');
  for(const key of ['taskId','projectSessionPick'])a.equal(await f(key).inputValue(),'');
  await f('projectMode').selectOption('new');
  await use(save);
  a.equal(await p.evaluate(()=>document.activeElement.name),'prompt');
  a.equal(await f('name').inputValue(),'Check');
  await f('prompt').fill('test');
  const summary=p.locator('[data-sch-summary]');
  await f('preset').selectOption('0 9 * * 0,6');
  await f('timeZone').fill('Asia/Seoul');
  await summary.filter({hasText:en?/Weekend\w* 09:00.*Asia\/Seoul/:/주말 09:00.*Asia\/Seoul/}).waitFor();
  await p.waitForFunction(()=>document.querySelector('[name=preview]').dataset.first?.includes('9:00'));
  await f('timeZone').fill('UTC');
  a.match(await summary.innerText(),en?/Calculating/:/계산 중/);
  await use(p.locator('[data-sch-dow="0"]'));
  a.match(await summary.innerText(),en?/Sat\w* 09:00/:/토 09:00/);
  await use(f('preview'));
  const rows=editor.locator('.sch-preview-list li');
  await rows.nth(4).waitFor();
  a.equal(await rows.count(),5);
  await fit();
  await close();
  console.log('PASS version clears old task/session, prompt focus, weekend, timezone, five slots',width);
};
