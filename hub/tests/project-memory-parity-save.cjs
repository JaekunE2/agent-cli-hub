'use strict';
module.exports=async ctx=>{
  const {p,use,q,sid,fit,api,a,width,actions,other,b,summary}=ctx;
  await p.evaluate(id=>select({kind:'recent',id}),sid);
  const answer=p.locator('.msg.assistant').filter({hasText:'테스트 확인 완료'}).first();
  await answer.waitFor();
  const save=answer.locator('[data-memory-mi]');
  if(width===1280){await answer.hover();await use(save)}
  else{
    await use(answer.locator('[data-msg-more]'));
    await use(p.getByRole('menuitem',{name:await save.getAttribute('aria-label'),exact:true}));
  }
  const field=q('textarea'),mode=q('[data-mode]'),toggle=q('[data-auto-memory]');
  const ready=()=>q('[data-save]:enabled').waitFor();
  await ready();
  await mode.waitFor();
  a.equal(await q('[data-session]').inputValue(),sid);
  a.equal(await field.inputValue(),'테스트 확인 완료');
  a.equal(await q('.crow').count(),0);
  a.ok(await q('[data-remove]').isHidden());
  a.ok(!await toggle.isChecked());
  for(const enabled of [true,false,true]){
    await toggle.setChecked(enabled);
    await ready();
    a.equal((await api('auto')).enabled,enabled);
  }
  for(const state of ['off','on','inherit']){
    await mode.selectOption(state);
    await ready();
    const config=await api('auto',{sessionId:sid});
    a.equal(config.mode,state);
    a.equal(config.enabled,state!=='off');
  }
  a.equal((await api('auto',{cwd:other})).enabled,false);
  await toggle.uncheck();
  await ready();
  await field.fill('   ');
  await use(q('[data-save]'));
  a.equal(actions.filter(v=>v.action==='save').length,0);
  await field.fill('삭제 대상 기록 <임시>');
  await use(q('[data-save]'));
  await ready();
  a.equal(await summary(),3);
  const [row]= (await api('list',{sessionId:sid})).notes;
  a.equal(row.group,'team');
  a.equal(row.preview,'삭제 대상 기록 <임시>');
  a.equal(actions.filter(v=>v.action==='save').length,1);
  a.equal((await api('list',{sessionId:b})).notes.length,1);
  await q('[data-groups]').selectOption('team');
  await ready();
  await q('input[type=search]').fill('삭제 대상');
  await q('input[type=search]').press('ArrowLeft');
  await q('input[type=search]').press('Enter');
  await ready();
  a.equal(await q('.crow').count(),1);
  await use(q('[data-graph]'));
  await q('[data-notes] svg').waitFor();
  await ready();
  await fit();
  Object.assign(ctx,{field,ready,id:row.id,remove:q('[data-remove]')});
};
