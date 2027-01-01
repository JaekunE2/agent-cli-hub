'use strict';
module.exports=async({p,a,read,use,form,save})=>{
  const rev=(await read()).revision;
  await use(p.locator('#projectAdd'));
  await form.locator('[name=title]').fill('검증');
  await use(form.locator('summary:has([data-check-count])'));
  const box=form.locator('[name=checks]');
  for(const [value,n] of [['항목\n\n항목',3],['가'.repeat(241),1],[Array.from({length:13},(_,i)=>i).join('\n'),13]]){
    await box.fill(value);
    await use(save);
    a.match(await box.evaluate(el=>el.validationMessage),new RegExp(n+'행'));
    a.equal(await box.inputValue(),value);
    a.equal((await read()).revision,rev);
  }
  await box.fill('저장\n\n<안전>');
  const preview=form.locator('[data-check-preview] li');
  a.equal(await preview.count(),2);
  a.equal(await preview.last().innerText(),'<안전>');
  a.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await use(save);
  await form.waitFor({state:'detached'});
  const updated=await read();
  a.equal(updated.revision,rev+1);
  a.deepEqual(updated.tasks.at(-1).checks,['저장','<안전>']);
};
