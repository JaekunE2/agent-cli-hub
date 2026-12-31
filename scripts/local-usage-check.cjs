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