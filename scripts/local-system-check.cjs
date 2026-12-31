'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  const result=await page.evaluate(async()=>{
    const row=(id,at,percent)=>({agent:'codex',channel:'terminal',requestId:id,startedAt:at,
      status:'running',percent,history:[{at,percent,message:'[Test] check'}]});
    const a=row('a',10,65),b=row('b',30,40);
    Object.assign(a,{status:'answered',endedAt:30,steeredAt:30});
    const n=progressGroups([b,a]).length;
    const divider=progressTimeline([b,a])[0].divider;
    Object.assign(a,{status:'done',percent:100});
    const host=document.body.appendChild(document.createElement('div'));
    const old=window.HUB_DIRECT_CLI;
    try{
      window.HUB_DIRECT_CLI={getCandidates:async()=>[{agent:'codex',id:'a',weekly:9}]};
      window.HUB_UX.syncQuotaChip(host,{agent:'codex',accountId:'a'});
      await new Promise(r=>setTimeout(r,10));
      const chip=host.querySelector('button');
      chip.click();
      return [n,divider.includes('65% → 40%'),progressGroups([b,a]).length,chip.textContent,
        state.usageFilter,!!HubPlugins.views.requests];
    } finally {host.remove();window.HUB_DIRECT_CLI=old}
  });
  assert.deepEqual(result,[1,true,2,'주간 91% 남음','codex',false]);
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>select({kind:'appearance',focusSection:'system'}));
    const tab=page.locator('.settings-index button',{hasText:'시스템'});
    await tab.waitFor({timeout:5000});
    await tab.focus();
    await page.keyboard.press('Enter');
    for(const id of ['btnBugReport','btnHubCheck','btnSandbox']){
      const b=page.locator('#sgSystemBody #'+id);
      await b.waitFor({timeout:3500});
      assert.equal(await b.evaluate(el=>typeof el.onclick),'function');
    }
    const compare=page.locator('#sgSystemBody [data-compare]');
    await page.locator('#sgSystemBody details summary').click();
    await compare.waitFor({timeout:3000});
    assert.equal(await compare.isDisabled(),true);
    assert.equal(await page.locator('#sgSystemBody input:checked').count(),0);
    assert.equal(await page.locator('#sgSystemBody select').inputValue(),'');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
  }
  console.log('System, progress, requests, quota OK');
};
