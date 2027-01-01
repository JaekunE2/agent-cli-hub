'use strict';
const a=require('node:assert/strict');
module.exports=async(page,width)=>{
  const badge=page.locator('#bar [data-workspace-folder]');
  const dialog=page.getByRole('dialog');
  const detail=page.locator('[data-folder-detail]');
  const touch=width===390;
  const use=el=>touch?el.tap():el.press('Enter');
  await badge.waitFor({state:'attached'});
  const en=await page.locator('html').getAttribute('lang')==='en';
  async function show(){
    if(await badge.isVisible())await use(badge);
    else{
      await use(page.locator('#bar [data-session-views]'));
      await use(page.getByRole('menuitem',{name:en?'Reference folder settings':'참조 폴더 설정',exact:true}));
    }
    await detail.waitFor();
  }
  async function close(){
    await page.keyboard.press('Escape');
    await detail.waitFor({state:'detached'});
  }
  async function fit(){
    a.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&
      document.documentElement.scrollWidth<=innerWidth+1),'Workspace fits viewport');
  }
  const title=needle=>page.waitForFunction(needle=>document.querySelector('#bar [data-workspace-folder]')?.title.includes(needle),needle);
  return {badge,dialog,detail,touch,use,en,show,close,fit,title};
};
