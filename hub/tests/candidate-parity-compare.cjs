'use strict';
module.exports=async({a,p,hit,keep})=>{
  await hit(p.locator('[data-compare-view]'));
  await hit(p.locator('[data-start] button'));
  const imgs=p.locator('[data-views] img');
  await imgs.nth(1).waitFor({timeout:30000});
  for(let i=0;i<2;i++){
    const el=imgs.nth(i);
    const box=await el.boundingBox();
    await el.click({position:{x:box.width/2,y:box.height*.65}});
    await p.waitForFunction(n=>document.querySelector('[data-count]').textContent.split('1개').length>n,i+1);
  }
  a.equal(await p.locator('[data-check] input').inputValue(),'ready');
  await hit(p.locator('[data-check] button').first());
  await p.locator('[data-results] figcaption').nth(3).waitFor({timeout:30000});
  a.equal(await p.locator('[data-results] figcaption').filter({hasText:'통과'}).count(),4);
  await hit(p.locator('[data-op=close]'));
  await p.locator('[data-start]:visible').waitFor({timeout:20000});
  await p.keyboard.press('Escape');
  await p.locator('[data-start]').waitFor({state:'detached'});
  keep();
};
