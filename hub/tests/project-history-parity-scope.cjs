'use strict';
module.exports=async({p,a,go,use,read,form,submit})=>{
  await go('board','1.0.0');
  await use(p.locator('#projectAdd'));
  await form.locator('[name=title]').fill('Version task');
  await use(submit);
  await form.waitFor({state:'detached'});
  const tasks=(await read()).tasks;
  a.deepEqual(tasks.map(t=>[t.title,t.version||'']),[['Base task',''],['Version task','1.0.0']]);
  for(const tab of ['board','flow','design']){
    await go(tab,'1.0.0');
    const panel=p.locator('#projectContent');
    await panel.getByText('Version task',{exact:true}).first().waitFor();
    a.equal(await panel.getByText('Base task',{exact:true}).count(),0);
    a.equal(await p.locator('#projectVersionPick').inputValue(),'1.0.0');
    a.ok(await p.locator('#view').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  await use(p.locator('#projectEdit'));
  const goal=['Version goal',...Array.from({length:24},(_,i)=>'Criterion '+i+' confirming saved version contents after refresh')].join('\n');
  await form.locator('[name=goal]').fill(goal);
  await use(submit);
  await form.waitFor({state:'detached'});
  await p.locator('.pj-goal').getByText('Version goal').waitFor();
  const preview=p.locator('#projectGoalPreview');
  a.ok(await preview.locator('span').evaluate(el=>el.scrollHeight>el.clientHeight));
  await use(preview);
  const body=p.locator('.pj-goal-body');
  a.equal(await body.textContent(),goal);
  await p.keyboard.press('Escape');
  await body.waitFor({state:'hidden'});
  a.ok(await preview.evaluate(el=>document.activeElement===el));
  await go('board');
  await p.locator('#projectContent').getByText('Base task',{exact:true}).first().waitFor();
  a.equal(await p.locator('#projectContent').getByText('Version task',{exact:true}).count(),0);
};
