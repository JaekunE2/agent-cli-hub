'use strict';
const a=require('node:assert/strict');

module.exports=async(p,item,modal)=>{
  const frame=p.frameLocator('.artifact-html-surface iframe');
  const menu=p.locator('.art-ctx-menu');
  const para=frame.locator('#headline');
  const open=async()=>{
    await para.click({button:'right'});
    await menu.waitFor();
    a(await menu.evaluate(el=>{
      const {left,top,bottom,right}=el.getBoundingClientRect();
      return bottom<=innerHeight&&right<=innerWidth&&el.contains(document.elementFromPoint(left+10,top+10));
    }));
  };
  await open();
  await p.keyboard.press('ArrowDown');
  a.equal(await p.evaluate(()=>document.activeElement.dataset.ctxIdx),'1');
  await p.keyboard.press('Escape');
  await menu.waitFor({state:'detached'});
  await open();
  await para.click({position:{x:10,y:12}});
  await menu.waitFor({state:'detached'});
  await frame.locator('input').click({button:'right'});
  a.equal(await menu.count(),0);
  if(modal){
    await p.locator('#avTitle').click({button:'right'});
    await menu.getByText('경로 복사').click();
    await menu.waitFor({state:'detached'});
    await p.locator('[data-av-more]').click();
    await p.locator('[data-av-copy]').click();
    a.deepEqual(await p.evaluate(()=>window.copies),[item.path,item.path]);
  }
};
