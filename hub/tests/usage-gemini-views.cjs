'use strict';
const a=require('node:assert/strict');
module.exports=async(p,use,filter)=>{
  const drawer=p.locator('.drw-panel');
  const close=async()=>{await p.keyboard.press('Escape');await drawer.waitFor({state:'detached'})};
  const fit=async node=>a.ok(await node.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&
    document.documentElement.scrollWidth<=innerWidth+1),'Usage overflow');
  for(const legacy of [false,true]){
    if(legacy){
      await use(p.locator('#uMore'));
      await use(p.getByRole('menuitem',{name:/기존 카드 전체 보기|Show all existing cards/i}));
    }
    const api=p.locator(legacy?'.ucard[data-usage-provider=gemini]':'.uring-grp[data-provider=gemini]');
    const accounts=p.locator(legacy?'.ucard[data-usage-card^="agyswap:"]':'.uring-subgrp');
    for(const [kind,n] of [['all',3],['agy',2],['gemini',1]])
      a.equal(await p.locator('[data-ufilt='+kind+'] .seg-cnt').textContent(),String(n),kind+' legacy='+legacy);
    await filter('gemini');a.equal(await accounts.count(),0);
    a.match(await api.innerText(),/Gemini API/);
    await use(api.locator(legacy?'.usage-open':'.uring-item'));
    a.match(await drawer.innerText(),/Gemini API/);await close();
    await filter('agy');a.equal(await api.count(),0);a.equal(await accounts.count(),2);
    const page=p.locator('.usage-page');
    a.match(await page.innerText(),/Antigravity · Gemini/);
    a.doesNotMatch(await page.innerHTML(),/Foreign quota|Other quota|unrelated@/);
    await fit(page);
    for(const [name,tier] of [['Nova','Pro'],['Orbit','Plus']]){
      const row=accounts.filter({hasText:name}),standby=name==='Orbit';
      const text=await row.innerText();
      a.ok(text.includes('Google AI '+tier));await fit(row);
      a.match(text,standby?/대기 계정|Standby/i:/사용 중|In Use|Active Now/i);
      if(standby)a.doesNotMatch(text,/%/);else a.match(text,/71%/);
      await use(row.locator(legacy?'.usage-open':'.uring-account-open'));
      const detail=await drawer.innerText();a.ok(detail.includes(name)&&detail.includes(tier));
      a.match(detail,standby?/Quota unavailable/:/71%/);
      a.doesNotMatch(detail,/Foreign quota|Other quota|unrelated@/);
      a.equal(await drawer.locator('#drwAgySwap').count(),Number(standby));
      await fit(drawer.locator('.drw-body'));await close();
    }
    await filter('all');
  }
};
