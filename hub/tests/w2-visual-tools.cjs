'use strict';
const a=require('node:assert/strict'),{checkMenu,escape,fit}=require('./w2-visual-common.cjs');
module.exports=async(p,width,en=false)=>{
  const button=p.locator('[data-chat-tools]:visible');
  await button.press('Enter');
  const categories=new Set();
  async function page(){
    const menu=await checkMenu(p),pane=menu.locator('.mm-desc-pane[role=status]');
    const headers=await menu.locator('.mm-heading').allTextContents();
    for(const title of headers)categories.add(title);
    a.ok(headers.length>=2&&headers.length<=4);
    a.equal(await menu.locator('.mm-item:not([data-desc])').count(),width===390?1:0);
    if(en)a.doesNotMatch(await menu.innerText(),/[가-힣]/);
    const labels=menu.locator('.mm-item[data-desc]:not(:disabled)');
    a.ok(await labels.count()>=2);
    const verify=async item=>{
      await fit(pane);
      a.equal(await pane.locator('.mm-desc-title').textContent(),(await item.innerText()).trim());
      a.equal(await pane.locator('.mm-desc-text').textContent(),await item.getAttribute('data-desc'));
      a.equal(await menu.evaluate(m=>getComputedStyle(m).flexDirection),width<640?'column':'row');
    };
    await labels.nth(1).hover();
    await verify(labels.nth(1));
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Home');
    if(await menu.locator('.mm-item:focus[data-desc]').count()===0)await p.keyboard.press('ArrowDown');
    await verify(labels.first());
    await p.keyboard.press('ArrowDown');
    await verify(labels.nth(1));
    await p.keyboard.press('ArrowUp');
    await verify(labels.first());
    return menu;
  }
  const menu=await page();
  if(width===390){
    await menu.getByText(en?'Show more':'더 보기',{exact:true}).click();
    await page();
    await menu.getByText(en?'Go back':'뒤로 가기',{exact:true}).click();
    await checkMenu(p);
  }
  a.ok(categories.size>=3&&categories.size<=4);
  await escape(p);
  a.ok(await button.evaluate(b=>b===document.activeElement));
};
