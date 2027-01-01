'use strict';
const a=require('node:assert/strict'),{checkMenu,escape,fit}=require('./w2-visual-common.cjs');
async function context(p,row,group){
  await row.click({button:'right'});
  let menu=await checkMenu(p);
  a.ok(await menu.locator('.mm-div').count()>=2);
  const danger=menu.locator('.mm-item').last();
  a.ok(await danger.evaluate(el=>el.classList.contains('danger')));
  a.match(await danger.innerText(),group?/그룹 숨기기/:/기록 삭제/);
  const items=menu.locator('.mm-item:not(:disabled)');
  await p.keyboard.press('Home');
  await p.keyboard.press('ArrowDown');
  a.ok(await items.nth(1).evaluate(el=>el===document.activeElement));
  await p.keyboard.press('ArrowUp');
  a.ok(await items.first().evaluate(el=>el===document.activeElement));
  await p.keyboard.press('End');
  await fit(danger);
  a.ok(await danger.evaluate(el=>el===document.activeElement));
  await escape(p);
  // Exercise both viewport edges independently of the sidebar's width.
  await row.evaluate(el=>el.dispatchEvent(new MouseEvent('contextmenu',{
    bubbles:true,cancelable:true,clientX:innerWidth-18,clientY:innerHeight-18
  })));
  menu=await checkMenu(p);
  const gap=await menu.evaluate(el=>{
    const b=el.getBoundingClientRect();
    return [innerWidth-b.right,innerHeight-b.bottom];
  });
  a.ok(gap.every(n=>Math.abs(18-n)<=1),JSON.stringify(gap));
  await escape(p);
}
module.exports=async(p,width)=>{
  const sidebar=p.locator('#btnMenu');
  if(width===390){
    await sidebar.press('Enter');
    await p.locator('body.drawer:not(.drawer-entering)').waitFor();
    const dimensions=await p.evaluate(()=>[document.body.scrollWidth,document.documentElement.scrollWidth]);
    a.deepEqual(dimensions,[width,width]);
  }
  for(const selector of ['#btnSideMore','#side [data-session-menu]']){
    const button=p.locator(selector).first();
    await button.press('Enter');
    await checkMenu(p);
    await escape(p);
    a.ok(await button.evaluate(el=>el===document.activeElement));
  }
  await context(p,p.locator('#side [data-sgrp-drag]:visible').first(),true);
  await context(p,p.locator('#side .srow[data-key^="recent:"]:visible').last(),false);
  await p.locator('#btnShortcuts').press('Enter');
  const dialog=p.locator('.drw-backdrop:visible').last();
  await fit(dialog);
  await p.keyboard.press('Tab');
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  if(width===390&&await sidebar.getAttribute('aria-expanded')==='true')await p.locator('#btnShortcuts').press('Escape');
  a.equal(await p.locator('body.drawer').count(),0);
};
