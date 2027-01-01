'use strict';
const a=require('node:assert/strict');
module.exports=async({p,click,row,save,remove})=>{
  for(let n=1;n<=3;n++){
    await click('addev');
    const name='회의 '+n;
    await p.fill('#ceT',name);
    await p.uncheck('#ceAll');
    await p.fill('#ceS','10:0'+n);
    await p.fill('#ceE','10:00');
    await save();
    a.match(await p.innerText('[data-cal-error]'),/종료 시각/);
    await p.fill('#ceE','11:00');
    await save();
    await row(name).waitFor();
  }
  await click('week');
  const blocks=p.locator('.cw-block[data-overlap-count="3"]');
  await blocks.nth(2).scrollIntoViewIfNeeded();
  const boxes=await blocks.evaluateAll(els=>els.map(el=>{
    const {left,right,top,bottom}=el.getBoundingClientRect();
    const at=document.elementFromPoint((left+right)/2,(top+bottom)/2);
    return {left,right,visible:el.contains(at)};
  }));
  a.equal(boxes.length,3);
  boxes.forEach((b,i)=>{
    a.ok(b.visible,JSON.stringify(boxes));
    a.ok(b.right>b.left+20);
    if(i)a.ok(boxes[i-1].right<=b.left);
  });
  a.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
  await blocks.first().focus();
  await p.keyboard.press('Tab');
  a.ok(await blocks.nth(1).evaluate(el=>el.matches(':focus-visible')));
  await p.keyboard.press('Enter');
  a.equal(await p.inputValue('#ceT'),'회의 2');
  await p.keyboard.press('Escape');
  await click('month');
  for(let n=1;n<=3;n++)await remove('회의 '+n);
};
