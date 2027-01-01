'use strict';
const a=require('node:assert/strict');

module.exports=async(p,use)=>{
  await use(p.locator('#uAccounts'));
  const rows=p.locator('#acBody [data-ac-swap] .swrow');
  await rows.first().waitFor();
  a.equal(await rows.count(),1);
  await use(p.locator('#acBody .ac-add summary'));
  await p.selectOption('#acProvider','gemini');
  await p.fill('#acLabel','Work in progress');
  const field=p.locator('#acFields [data-f=apiKey]');
  await field.fill('synthetic only');
  await field.evaluate(el=>el.setSelectionRange(2,5));
  const preserved=()=>field.evaluate(el=>el===document.activeElement&&el.value==='synthetic only'&&
    el.selectionStart===2&&el.selectionEnd===5&&el.closest('details').open);
  await p.clock.fastForward(4600);
  await p.waitForFunction(()=>state.agySwapAccounts[0].name==='Pending'&&agyPollTimer!=null);
  a.match(await rows.first().innerText(),/Pending/);
  a.ok(await preserved());
  await p.clock.fastForward(4600);
  await p.waitForFunction(()=>state.agySwapAccounts.length===2&&!state.agySwapRefreshing&&agyPollTimer===null);
  a.equal(await rows.count(),2);
  a.match(await rows.last().innerText(),/Orbit/);
  a.match(await p.locator('[data-ac-swap-count]').innerText(),/Antigravity 2/);
  a.equal(await p.inputValue('#acLabel'),'Work in progress');
  a.equal(await p.inputValue('#acProvider'),'gemini');
  a.equal(await p.inputValue('#acType'),'gemini');
  a.ok(await preserved());
  await p.keyboard.press('Escape');
  await p.locator('#acBody').waitFor({state:'detached'});
};
