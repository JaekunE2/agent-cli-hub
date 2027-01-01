'use strict';
module.exports=async({p,a,run,calls,writes,hit})=>{
  const rows=run.candidates;
  a.deepEqual(rows.map(r=>r.check),['pass','fail','pass']);
  a.equal(rows[2].repairOf,rows[1].id);
  a.deepEqual(writes.map(b=>b.action),['start']);
  a.deepEqual(calls.map(c=>c.direction).sort(),['first','second','second']);
  a.ok(!JSON.stringify(calls).includes('sample-value-127'));
  for(const c of calls){
    a.deepEqual(c.screen.actions.map(step=>step.type),['click','fill','click']);
    a.match(c.screen.actions[1].selector,/query/);
    a.match(c.screen.actions[2].selector,/run/);
  }
  const errors=rows[1].screen.devices.map(s=>s.error);
  a.ok(errors.every(e=>e.includes('3번째 클릭 실패')));
  a.match(await p.locator('.candidate-screens').innerText(),/3번째 클릭 실패/);
  await hit(p.locator('[data-clear-steps]'));
  a.equal(await p.locator('[data-candidates-form] ol li').count(),0);
  a.ok(await p.locator('[data-record-steps]').evaluate(e=>e===document.activeElement));
  a.ok(await p.locator('[name=selector]').isVisible());
  a.ok(calls.slice(0,2).every(c=>c.previousTest==null));
  a.equal(calls.at(-1).previousTest,'PC · 3번째 클릭 실패 · 요소가 없습니다.\n모바일 · 3번째 클릭 실패 · 요소가 없습니다.');
};
