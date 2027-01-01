'use strict';
module.exports=async ctx=>{
  const {page,panel,input,history,inputs,runs,reload,cursor,a}=ctx;
  await page.setViewportSize({width:375,height:760});
  const text='Fix search and verify mobile';
  if(cursor)await require('./project-leader-cursor.cjs')(ctx,ctx.p.id,text);
  else await input.fill(text);
  const checkbox=panel.locator('[name=planFirst]');
  await checkbox.press('Space');
  a.ok(await checkbox.isChecked());
  await reload();
  a.ok(await checkbox.isChecked());
  a.equal(await input.inputValue(),text);
  await input.press('Enter');
  const approve=history.locator('[data-decision=approve]');
  await approve.waitFor();
  for(const [width,height] of [[320,520],[844,390],[1280,720],[390,844],[375,760]]){
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>{
      const button=document.querySelector('[data-decision=approve]');
      const box=button?.getBoundingClientRect();
      return box&&box.top>0&&box.bottom<=innerHeight&&
        button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
    });
    a.ok(await history.evaluate(el=>[el,el.querySelector('[role=log]')].every(n=>n.scrollWidth<=n.clientWidth+1)));
  }
  a.equal(runs.length,0);
  a.equal(inputs().length,1);
  const choices=history.locator('[data-pick-task]');
  a.equal(await choices.count(),2);
  await choices.first().uncheck();
  a.ok(await approve.isDisabled());
  await history.getByText('선행 작업 함께 선택',{exact:true}).click();
  a.ok(await choices.first().isChecked());
  a.ok(await approve.isEnabled());
  await require('./project-leader-edit.cjs')(ctx,choices,approve);
  if(!cursor)await require('./project-leader-preview.cjs')(ctx);
};
