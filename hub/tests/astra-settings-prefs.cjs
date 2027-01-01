'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act,check,touch})=>{
  await p.route('**/api/delegation/config',r=>r.fulfill({json:{}}));
  await p.evaluate(()=>select({kind:'appearance'}));
  const tabs=p.locator('.settings-index button');
  a.equal(await tabs.count(),8);
  await check('appearance','.settings-groups',async()=>{
    if(touch)a.equal(await tabs.evaluateAll(xs=>new Set(xs.map(x=>x.offsetTop)).size),2);
  });
  await p.locator('.settings-find input').press('Tab');
  a.ok(await p.locator('.settings-index :focus-visible').count());
  for(const tab of await tabs.all()){
    if(touch)await tab.tap();else await tab.press('Enter');
    const key=await tab.getAttribute('aria-controls');
    a.equal(await p.locator('.settings-block:visible').getAttribute('id'),key);
    for(const d of await p.locator('.settings-disclosure:visible').all()){
      if(await d.getAttribute('aria-expanded')==='true')await d.press('Enter');
      await d.press('Enter');
      a.ok(await p.isVisible('#'+await d.getAttribute('aria-controls')));
    }
    if(key==='settings-sgTheme')await require('./astra-settings-visuals.cjs')({p,act});
    for(const f of await p.locator('.settings-basics select:visible').all()){
      const v=await f.inputValue();
      const alt=await f.evaluate(s=>[...s.options].find(o=>!o.disabled&&o.value!==s.value)?.value);
      if(alt!=null){
        await f.selectOption(alt);
        await f.selectOption(v);
        a.equal(await f.inputValue(),v);
      }
    }
    if(key==='settings-sgNotifications'||key==='settings-sgDelegation')
      await require('./astra-settings-policy.cjs')({p,act,key});
    if(key==='settings-sgMemory'||key==='settings-sgRemote')
      await require('./astra-settings-services.cjs')({p,act,key});
    a.ok(await p.locator('#'+key).evaluate(e=>[e,...e.querySelectorAll('.settings-group,.settings-group-body')].every(n=>n.scrollWidth<=n.clientWidth+1)),key);
  }
  const input=p.locator('.settings-find input');
  await input.fill('no-match-astra');
  a.equal(await p.locator('.settings-block:visible').count(),0);
  await input.fill('CHBook');
  a.ok(await p.isVisible('#chbUrl'));
  await input.press('Escape');
  a.equal(await input.inputValue(),'');
  await act('[aria-controls=settings-sgCHBook]');
};
