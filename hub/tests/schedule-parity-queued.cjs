'use strict';
const a=require('node:assert/strict');
module.exports=async({page,post,read,prior,schedules})=>{
  const next=schedules[1],route='schedules/'+next.id,after=read();
  a.equal(after.runs.length,4);
  const [confirmed,q1,q2,other]=after.runs;
  a.equal(confirmed.id,prior.id);
  a.equal(confirmed.reason,'USER_CONFIRMED_END');
  a.deepEqual(after.runs.slice(1).map(r=>r.status),['queued','queued','queued']);
  a.deepEqual([q1.scheduleId,q2.scheduleId,other.scheduleId],[next.id,next.id,schedules[2].id]);
  a.equal((await post(route+'/hold',{revision:99,held:true})).status,409);
  a.deepEqual(read(),after);
  await page.keyboard.press('Escape');
  const row=page.locator('.schedule-card').filter({has:page.locator('h3',{hasText:/^Next$/})});
  const hold=row.locator('[data-schedule-action=hold]');
  await hold.click();
  await row.locator('[data-schedule-held]').waitFor();
  const saved=read();
  a.equal(saved.runs.length,4);
  a.deepEqual(saved.runs[0],confirmed);
  for(const i of [1,2]){
    const result=saved.runs[i];
    a.deepEqual(result,{...after.runs[i],status:'cancelled',reason:'HELD',finishedAt:result.finishedAt});
    a.ok(Date.parse(result.finishedAt)>0);
  }
  a.deepEqual(saved.runs[3],other);
  a.deepEqual(saved.schedules[2],after.schedules[2]);
  await hold.click();
  await row.locator('[data-schedule-held]').waitFor({state:'detached'});
  a.deepEqual(read().runs,saved.runs);
  a.deepEqual(read().schedules.map(s=>s.state),['paused','paused','paused']);
  a.equal(read().schedules[1].held,false);
  a.equal(read().schedules[1].revision,3);
  console.log('PASS stale revision blocked, scoped cancellation of two queued runs, release does not replay');
};
module.exports.message=async page=>{
  const message=await page.locator('.hub-confirm').innerText();
  const en=process.env.ACH_LANG==='en';
  if(en)a.doesNotMatch(message,/[가-힣]/);
  a.match(message,en?/do not start automatically/:/자동으로 시작되지 않습니다/);
  a.match(message,en?/all queued runs for that schedule only/:/그 스케줄의 대기 작업이 모두 취소/);
  return en?'A user confirmed this run ended.':'사용자가 실행 종료를 확인했습니다.';
};
