const assert = require('node:assert/strict');
module.exports = async page => {
  const result = await page.evaluate(async () => {
    const saved = [state.usage, state.usageLegacyGrid, state.usageFilter, openUsageDetailDrawer];
    const opened = [];
    try {
      openUsageDetailDrawer = a => opened.push(usageKindOf(a));
      const accounts = ['claude','codex'].map(type => ({
        id:'default',label:'test',type,provider:type,ok:true,
        meters:[{name:'5h',usedPercent:20}]
      }));
      state.usage={...state.usage,accounts};
      for (const legacy of [false,true]) {
        state.usageLegacyGrid=legacy;
        for (const provider of ['codex','claude']) {
          state.usageFilter=provider;
          paintUsage();
          document.querySelector('#view [data-usage-card]').click();
        }
      }
      state.usage={...state.usage,accounts:accounts.slice(0,1)};
      state.usageLegacyGrid=false;
      state.usageFilter='codex';
      paintUsage();
      opened.push(document.querySelector('#view .uring-grp')?.dataset.provider);
      opened.push(usageEntryFilter('',{kind:'recent',sessionAgent:'codex'}));
      return opened;
    } finally {
      [state.usage,state.usageLegacyGrid,state.usageFilter,openUsageDetailDrawer]=saved;
      paintUsage();
    }
  });
  assert.deepEqual(result,['codex','claude','codex','claude','codex','codex']);
  console.log('usage: duplicate IDs, legacy, empty provider, recent ok');
};

// Only counts leave the test browser. Never force a refresh or switch accounts.
module.exports.counts=async page=>{
  await page.evaluate(async()=>{
    await select({kind:'usage'});
    state.usageFilter='all';
    state.usageLegacyGrid=false;
    await refreshUsage(false);
  });
  await page.waitForFunction(()=>state.usage?.available && !state.usageLoading &&
    (!state.features?.agy || (!state.agySwapRefreshing && (state.agySwapAccounts || state.agyError || state.agyQuota))));
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    const result=await page.evaluate(()=>{
      paintUsage();
      const count=s=>document.querySelectorAll(s).length;
      const rings=k=>count('.uring-grp[data-provider="'+k+'"] .uring-item[data-usage-card]');
      const badges=[...document.querySelectorAll('[data-provider=codex] .usage-plan')].map(n=>n.textContent);
      const actual=kind=>state.usage.accounts.filter(r=>usageKindOf(r)===kind).length;
      return {
        cli:count('.uring-subgrp [data-usage-card^="agyswap:"]'),
        profiles:state.features?.agy ? state.agySwapAccounts?.length || 0 : 0,
        api:rings('gemini'),keys:actual('gemini'),codex:rings('codex'),accounts:actual('codex'),
        pro:badges.filter(t=>t==='Pro').length,plus:badges.filter(t=>t==='Plus').length,
        overflow:document.documentElement.scrollWidth>innerWidth+1,
      };
    });
    console.log('Usage',width,JSON.stringify(result));
    assert.equal(result.cli,result.profiles);
    assert.equal(result.api,result.keys);
    assert.equal(result.codex,result.accounts);
    assert.equal(result.overflow,false);
  }
};