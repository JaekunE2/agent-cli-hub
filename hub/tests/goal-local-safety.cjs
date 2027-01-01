'use strict';
const a=require('node:assert/strict');
module.exports=async(primary,open,show)=>{
  const records=p=>p.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('ach.goal.confirmed.')));
  const saved=await records(primary);
  a.equal(saved.length,1);
  a.match(saved[0][1],/^\d+$/);
  a.doesNotMatch(saved[0][0],/목표/);
  const peer=await open(390);
  await show(peer,'chat');
  const bar=peer.locator('[data-session-goal]:visible');
  const mark=bar.locator('[data-goal-action="complete"]');
  const confirm=bar.getByRole('button',{name:'달성 기록'});
  await mark.waitFor();
  a.ok(await bar.locator('[data-goal-local]').isHidden());
  await mark.tap();
  await peer.evaluate(()=>{
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key.startsWith('ach.goal.confirmed.'))throw new DOMException('test','QuotaExceededError');
      return set.call(this,key,value);
    };
  });
  await confirm.tap();
  await peer.getByText('이 기기에 달성 기록을 저장할 수 없습니다.').waitFor();
  a.ok(await bar.locator('[data-goal-local]').isHidden());
  await peer.reload();
  await peer.waitForFunction(()=>typeof booted!=='undefined'&&booted);
  await show(peer,'chat');
  await mark.tap();
  await peer.evaluate(()=>{window.HUB_RELAY_READONLY=true});
  await confirm.tap();
  a.deepEqual(await records(peer),[]);
  a.deepEqual(await records(primary),saved);
  await peer.evaluate(()=>select({kind:'home'}));
  console.log('PASS Goal device isolation, no objective in storage, blocked storage and read-only transition');
};
