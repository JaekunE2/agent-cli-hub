'use strict';
const apiExecution={agent:'local',model:'offline-model',serverId:'offline',effort:'high'};
exports.seed=p=>{
  p.termIds=['2'];
  p.tasks=[
    {id:'a',title:'Original card',stage:'doing',termId:'2',detail:'old',after:[],checks:['retained'],
      lastRun:{agent:'codex',source:'task',termId:'2',startedAt:Date.now()}},
    {id:'b',title:'Offline',stage:'planned',termId:'',detail:'',after:[],apiExecution}
  ];
};
exports.setup=(p,{id})=>p.route('**/api/projects/task-reply*',r=>r.fulfill({json:{
  projectId:id,taskId:'a',termId:'2',agent:'codex',sessionId:'current',canSend:true,receipts:[]}}));
exports.test=async({p,a,read,use,go})=>{
  const form=p.locator('dialog.pj-dialog[open]'),save=form.locator('.dlg-foot .primary');
  const posts=[];
  p.on('request',r=>{
    if(r.method()==='POST'&&r.url().includes('/api/projects/task-reply'))posts.push(1);
  });
  await go();
  async function edit(id){
    await use(p.locator('[data-task='+id+'] [data-edit]'));
    await use(p.locator('[data-drw-edit]'));
  }
  await edit('a');
  await form.locator('[name=detail]').fill('바뀐 지시');
  await form.locator('[name=prepareReply]').check();
  await use(save);
  const input=p.locator('[data-card-reply-form] textarea');
  await input.waitFor();
  a.equal(await input.inputValue(),'바뀐 지시');
  a.equal(posts.length,0);
  const updated=(await read()).tasks[0];
  a.equal(updated.termId,'2');
  a.equal(updated.lastRun.termId,'2');
  a.deepEqual(updated.checks,['retained']);
  a.equal(updated.detail,'바뀐 지시');
  await p.keyboard.press('Escape');
  await require('./project-history-parity-checks.cjs')({p,a,read,use,form,save});
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>booted);
  await go();
  await edit('b');
  const title=form.locator('[name=title]');
  await title.fill('오프라인 수정');
  a.ok(await save.isEnabled());
  a.equal(await form.locator('[value=delete]').getAttribute('type'),'button');
  await title.press('Enter');
  await form.waitFor({state:'detached'});
  const edited=(await read()).tasks.find(t=>t.id==='b');
  a.equal(edited.title,'오프라인 수정');
  a.deepEqual(edited.apiExecution,apiExecution);
  a.equal(posts.length,0);
};
