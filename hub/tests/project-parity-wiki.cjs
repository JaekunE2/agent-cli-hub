'use strict';
module.exports=async({p,menu,ready,requests,a,width,board})=>{
  const large=width===1280;
  if(large){
    for(const width of [390,360,1280]){
      await p.setViewportSize({width,height:850});
      await choice();
    }
  }
  const reads=()=>requests.filter(([,s])=>s==='/api/project-wiki').length;
  a.equal(reads(),0);
  await menu('프로젝트 위키');
  await p.locator('.wiki-layout').waitFor();
  if(large){
    await p.locator('[data-note-mode]').click();
    await p.locator('.group-note-editor').fill('hello wiki');
    await p.locator('[data-note-save]').click();
  }
  await p.locator('.group-note-preview').getByText('hello wiki').first().waitFor();
  a.ok(reads());
  await p.locator('[data-note-use]').click();
  a.match(await p.locator('#projectLeaderInput').inputValue(),/> hello wiki/);
  await p.reload();await ready();
  await menu('목표 · 설계 수정');
  const d=p.locator('.pj-dialog[open]');
  const wiki=d.locator('[name=useWiki]'),auto=d.locator('[name=autoModel]');
  await d.locator('details:has([name=useWiki]) summary').first().click();
  a.equal(await wiki.isChecked(),!large);
  await wiki.setChecked(large);
  await d.locator('.pj-project-options > summary').click();
  a.equal(await auto.isChecked(),large);
  const manual=d.locator('[data-manual-model]');
  a.equal(await manual.isVisible(),!large);
  await auto.uncheck();
  await manual.locator('[name=modelPick]').waitFor();
  a.equal(await manual.locator('[name=model]').inputValue(),'saved-model');
  await auto.check();
  a.ok(await d.locator('[data-auto-hint]').isVisible());
  if(large)await auto.uncheck();
  await d.locator('.dlg-foot .primary').click();
  await d.waitFor({state:'hidden'});
  const saved=await board();
  a.deepEqual([!!saved.autoModel,saved.model,!!saved.useWiki],[!large,'saved-model',large]);
  await p.reload();await ready();
  if(!large)a.equal((await board()).tasks.find(t=>t.id==='choice').aiChoice,undefined);
  async function choice(){
    const card=p.locator('.pj-task[data-task=choice]');
    a.match(await card.innerText(),/alpha/);
    await card.getByRole('button',{name:'Example',exact:true}).click();
    const show=p.getByText('AI 선택 · alpha · 추론 high',{exact:true});
    await show.press('Enter');
    await p.getByText('여러 모듈의 상태 일치 검증',{exact:true}).waitFor();
    const bounds=await show.evaluate(async el=>{
      const right=el.getBoundingClientRect().right;
      const sliding=[];
      for(let n=el;n;n=n.parentElement){
        for(const a of n.getAnimations())if(a.playState==='running'&&
          Number.isFinite(a.effect.getComputedTiming().endTime))sliding.push(a.finished);
      }
      await Promise.allSettled(sliding);
      const box=el.getBoundingClientRect();
      return {right,after:box.right,left:box.left,width:innerWidth,moving:sliding.length};
    });
    console.log('AI choice bounds',JSON.stringify(bounds));
    a.ok(bounds.left>=0&&bounds.after<=bounds.width);
    await p.keyboard.press('Escape');
  }
};
