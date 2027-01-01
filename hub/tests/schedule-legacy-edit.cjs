'use strict';
const a=require('node:assert/strict');
require('./phase-fixture.cjs')(require('./schedule-legacy-seed.cjs'),async f=>{
  const {initial,read}=f.data;
  const mismatches=[];
  for(const width of [1280,390]){
    const p=await f.open(width,null,width===390);
    await p.evaluate(()=>select({kind:'schedules'}));
    const en=process.env.ACH_LANG==='en';
    const next=en?'Expected next run':'다음 실행 예상';
    const resumed=en?'If resumed':'재개 시 예상';
    for(const [i,s] of initial.schedules.entries()){
      const card=p.locator('.schedule-card').filter({has:p.getByRole('heading',{name:s.name,exact:true})});
      const edit=card.locator('[data-schedule-action=edit]');
      if(width===390)await edit.tap();else await edit.press('Enter');
      const form=p.locator('.sch-editor');
      const field=name=>form.locator('[name='+name+']');
      a.equal(await field('accountId').inputValue(),s.target.accountId);
      a.ok(await field('fallbackAccountId').isDisabled());
      a.ok(await field('verifyPath').isDisabled());
      a.equal(await field('verifyPath').inputValue(),s.verification?.path||'');
      const review=form.locator('[data-sch-review]');
      if(s.verification||s.target.fallbackAccountId){
        const fieldValue=s.verification?.path||s.target.fallbackAccountId;
        a.ok((await review.innerText()).includes(fieldValue));
        a.equal(await field('replaceUnsupported').isChecked(),false);
      }else a.equal(await review.count(),0);
      const summary=await p.locator('[data-sch-summary]').innerText();
      const expected=i===3?next:resumed;
      if(!summary.includes(expected))mismatches.push({width,name:s.name,expected,markedActive:summary.includes(next)});
      await p.keyboard.press('Escape');
      await form.waitFor({state:'detached'});
      a.deepEqual(read(),initial);
    }
    await p.close();
    console.log('PASS existing accounts, automatic verification, opt-in and cancel',width);
  }
  a.deepEqual(mismatches,[],'Only enabled timers have an upcoming run');
},{schedules:true}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1});
