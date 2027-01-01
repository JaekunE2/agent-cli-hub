'use strict';
const a=require('node:assert/strict');
module.exports=async(p,mock)=>{
  await p.evaluate(()=>select({kind:'appearance',focusSection:'chbook'}));
  await p.waitForSelector('#chbAdapter:enabled');
  a.equal(await p.locator('#topRightAppBtn').isVisible(),false);
  a.equal(await p.locator('#hubTopRightApp').inputValue(),'none');
  a.equal(await p.locator('#gdSettings').evaluate(el=>el.hidden),true);
  const nav=p.locator('.settings-index button');
  a.equal(await nav.count(),8);
  for(const tab of await nav.all()){
    await tab.focus();await p.keyboard.press('Enter');
    a.equal(await tab.getAttribute('aria-pressed'),'true');
    a.ok(await tab.evaluate(el=>el.matches(':focus-visible')&&el.scrollWidth<=el.clientWidth+1));
    a.ok(await p.locator('.settings-block:visible').count());
  }
  await p.waitForSelector('#opModel',{state:'attached'});
  await p.waitForSelector('#delegationSettings select:enabled',{state:'attached'});
  const missing=await p.evaluate(()=>{
    if(document.documentElement.lang!=='en')return [];
    const found=new Set();
    for(const el of document.querySelectorAll('.settings-layout *')){
      if(el.closest('svg,code,pre,script,style'))continue;
      for(const text of [...[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent),
        ...['title','aria-label','placeholder'].map(k=>el.getAttribute(k)||'')]){
        if(/[가-힣]/.test(text))found.add(el.closest('.settings-group')?.getAttribute('aria-labelledby')||el.tagName);
      }
    }
    return [...found];
  });
  a.deepEqual(missing,[]);
  const search=p.locator('.settings-find input');
  await search.fill('CHBook');await search.press('Enter');
  a.ok(await p.evaluate(()=>document.activeElement.closest('.settings-group')!==null));
  await search.press('Escape');a.equal(await search.inputValue(),'');
  await p.click('.settings-index [aria-controls=settings-sgCHBook]');
  await p.focus('#chbAdapter');await p.keyboard.press('ArrowDown');
  await p.waitForSelector('#chbRoutes:visible');
  await p.keyboard.press('ArrowUp');
  a.equal(await p.locator('#chbRoutes').isVisible(),false);
  a.ok(mock.calls.every(c=>['chbook/config','drive/status'].includes(c)));
};
