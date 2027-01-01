'use strict';
const a=require('node:assert/strict');
const seed=()=>{};
async function test({open,server}){
  const read=async()=>(await(await server.api('calendar')).json()).items;
  for(const width of [1280,390]){
    const p=await open(width);
    await p.evaluate(()=>select({kind:'calendar'}));
    const day=p.locator('[data-cal-day][aria-pressed=true]');
    const today=await day.getAttribute('data-cal-day');
    await day.press('ArrowRight');
    await p.waitForFunction(d=>document.activeElement.dataset.calDay&&document.activeElement.dataset.calDay!==d,today);
    await p.keyboard.press('ArrowLeft');
    a.equal(await day.getAttribute('data-cal-day'),today);
    const click=id=>p.locator('[data-cal="'+id+'"]').first().click();
    const row=s=>p.locator('.cal-selected [data-cit]').filter({hasText:s});
    const save=()=>p.locator('[data-ok]').click();
    const remove=async s=>{
      await row(s).click();
      await p.locator('[data-del]').click();
      await p.locator('dialog.hub-confirm button[value="ok"]').click();
      await row(s).waitFor({state:'detached'});
    };
    await click('addev');
    await p.fill('#ceT','기간 일정');
    await p.fill('#ceD','2027-01-13');
    await p.fill('#ceUntil','2027-01-12');
    await save();
    a.equal(await p.getAttribute('#ceUntil','aria-invalid'),'true');
    a.match(await p.innerText('[data-cal-error]'),/종료일/);
    await p.fill('#ceUntil','2027-01-15');
    await save();
    await row('기간 일정').click();
    a.equal(await p.inputValue('#ceUntil'),'2027-01-15');
    await p.fill('#ceT','변경 일정');
    await p.fill('#ceUntil','2027-01-18');
    await save();
    await row('변경 일정').waitFor();
    a.equal((await read()).find(x=>x.title==='변경 일정').endDate,'2027-01-18');
    await remove('변경 일정');
    await click('addtask');
    await p.fill('#ctT','기한 확인');
    await save();
    await row('기한 확인').click();
    await p.keyboard.press('Escape');
    await p.locator('#ctT').waitFor({state:'detached'});
    await row('기한 확인').click();
    await p.fill('#ctT','확인 변경');
    await p.fill('#ctD','2027-01-14');
    await save();
    await row('확인 변경').waitFor();
    a.equal((await read()).find(x=>x.title==='확인 변경').date,'2027-01-14');
    await remove('확인 변경');
    await require('./calendar-phase-overlap.cjs')({p,click,row,save,remove});
    a.ok(!(await read()).some(x=>['event','task'].includes(x.kind)));
    console.log('PASS',width,'calendar period, tasks, edit/delete, keyboard, 3-way overlap');
  }
}
require('./phase-fixture.cjs')(seed,test,{schedules:true}).catch(e=>{console.error(e);process.exitCode=1});
