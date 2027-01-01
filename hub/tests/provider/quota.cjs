'use strict';
const a=require('node:assert/strict');
module.exports=async(page,width)=>{
  const reset=new Date(Date.now()+3600_000).toISOString();
  const set=async (five,weekly,model=8,when=reset)=>page.evaluate(({five,weekly,model,when})=>{
    const a={id:'local',ok:true,provider:'Codex',label:'fixture',meters:[
      {name:'Codex 5h',usedPercent:five,resetsAt:when},{name:'Weekly',usedPercent:weekly},
      {name:'GPT-5 limit',usedPercent:model}]};
    state.usage={accounts:[a],available:true,generatedAt:Date.now()};
    state.agyQuota={};state.agySwapAccounts=[];
    window.HUB_OPS.syncInboxBadge();
    return [homeStatsHTML(),usageLowInfo(a)?.label,usageAccountRingItem(a)];
  },{five,weekly,model,when});
  const [home,label,ring]=await set(90,33);
  a.match(home,/5시간 한도 임박/);
  a.equal(label,'5시간 부족');
  a.match(ring,/5시간 10% · 부족/);
  a.doesNotMatch(ring,/주간 67% · 부족/);
  const show=()=>page.evaluate(()=>window.HUB_OPS.openEventInbox());
  await show();
  const row=page.locator('[data-ib-key^="quota:"]');
  await row.waitFor();
  a.match(await row.innerText(),/5시간 한도 임박/);
  a.match(await row.innerText(),/초기화/);
  await row.locator('[data-ib-ack]').press('Enter');
  await row.waitFor({state:'hidden'});
  await set(96,33);
  a.equal(await row.count(),0);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof booted!=='undefined'&&booted);
  await set(97,33);
  await show();
  a.equal(await row.count(),0);
  await set(97,91);
  a.match(await row.innerText(),/주간 한도 임박/);
  await row.locator('[data-ib-ack]').click();
  await set(97,92,99);
  a.match(await row.innerText(),/모델별 한도 임박/);
  await set(10,12);
  await set(92,12);
  a.match(await row.innerText(),/5시간 한도 임박/);
  await row.locator('[data-ib-ack]').click();
  await set(92,12,10,new Date(Date.parse(reset)+3600_000).toISOString());
  a.equal(await row.count(),1);
  await page.evaluate(reset=>localStorage.setItem('hub.inbox.quotaAck.v1',JSON.stringify({
    'codex:local':'codex:local|Codex 5h:'+reset+':90'
  })),reset);
  await set(96,20);
  a.equal(await row.count(),0);
  a.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log('PASS 5h/weekly/model limits, dismissal, reload, recovery and reset',width);
};
