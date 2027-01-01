'use strict';
const a=require('node:assert/strict');
module.exports=async(p,width)=>{
  const inbox=p.locator('#hubEventInboxHost'),rowsQ=inbox.locator('[data-ib-key^="quota:"]');
  const show=async()=>{
    await p.keyboard.press('Alt+Shift+i');
    await inbox.locator('[data-ib-f=quota]').first().click();
  };
  await show();
  a.equal(await rowsQ.count(),2);
  await inbox.locator('[data-ib-key="quota:claude:shared"] [data-ib-open]').press('Enter');
  await p.locator('[data-usage-meters]:visible').waitFor();
  a.equal(await p.locator('.usage-target').textContent(),'Claude QA');
  a.equal(await p.evaluate(()=>state.usageFilter),'claude');
  await p.keyboard.press('Escape');
  await show();
  a.equal(await rowsQ.count(),1);
  a.equal(await rowsQ.first().getAttribute('data-ib-key'),'quota:codex:shared');
  const storage='hub.inbox.quotaAck.v1';
  const previous=await p.evaluate(key=>{
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k===key)throw new DOMException('full','QuotaExceededError');
      return set.call(this,k,v);
    };
    window.resetStorage=()=>{Storage.prototype.setItem=set;};
    return localStorage.getItem(key);
  },storage);
  await rowsQ.locator('[data-ib-ack]').click();
  a.equal(await rowsQ.count(),1);
  a.equal(await p.evaluate(key=>{window.resetStorage();return localStorage.getItem(key);},storage),previous);
  const bulk=inbox.locator('[data-ib-ack-all]'),dialog=p.locator('dialog.hub-confirm[open]');
  await bulk.click();
  await dialog.waitFor();
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  a.equal(await rowsQ.count(),1);
  await bulk.click();
  await dialog.locator('[value=ok]').press('Enter');
  await rowsQ.waitFor({state:'hidden'});
  a.ok(await bulk.isDisabled());
  a.deepEqual(await p.evaluate(key=>Object.keys(JSON.parse(localStorage.getItem(key))).sort(),storage),['claude:shared','codex:shared']);
  await p.keyboard.press('Escape');
  console.log('PASS',width,'real tokens, quota navigation, provider-specific detail, rollback and bulk acknowledgment');
};
