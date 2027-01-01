'use strict';
module.exports=async({p,a,q,use,ready,panel,field,cwd,other,actions,api,foreign})=>{
  await use(p.locator('[data-memory-browse]'));
  await ready();
  const draft='폴더를 바꿔도 보존할 변경';
  const move=async dir=>{
    await p.evaluate(dir=>{window.openFolderPickerDialog=(_,pick)=>pick(dir)},dir);
    await use(q('[data-pick]'));
    await q('.crow').filter({hasText:dir===cwd?'다른 세션 보존':'외부 폴더 보존'}).waitFor();
    await ready();
    a.ok(await q('[data-remove]').isHidden());
    a.equal(await q('[data-next]').inputValue(),'검증만');
  };
  await q('[data-next]').fill('검증만');
  await field.fill(draft);
  for(const dir of [other,cwd,other]){
    await move(dir);
    a.equal(await field.inputValue(),draft);
  }
  const note=q('.crow').filter({hasText:'외부 폴더 보존'});
  const reads=()=>actions.filter(b=>b.action==='read'&&b.id===foreign.id).length;
  const before=reads();
  const dialog=p.locator('.hub-confirm[open]');
  await use(note);
  await dialog.waitFor();
  a.equal(reads(),before,'Folder change lost the dirty flag');
  await use(dialog.locator('[value=cancel]'));
  await ready();
  a.equal(await field.inputValue(),draft);
  a.equal(reads(),before);
  await use(note);
  await use(dialog.locator('[value=ok]'));
  await ready();
  a.equal(reads(),before+1);
  a.equal(await field.inputValue(),'외부 폴더 보존');
  a.deepEqual((await api('list',{cwd:other})).notes.map(row=>row.id),[foreign.id]);
  await move(cwd);
  await use(q('.crow').filter({hasText:'다른 세션 보존'}));
  await ready();
  a.equal(await dialog.count(),0);
  a.equal(await field.inputValue(),'다른 세션 보존');
  await field.focus();
  await p.keyboard.press('Tab');
  a.ok(await panel.evaluate(el=>el.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')));
  await p.keyboard.press('Escape');
  await panel.waitFor({state:'detached'});
};
