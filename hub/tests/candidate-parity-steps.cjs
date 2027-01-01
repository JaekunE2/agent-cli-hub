'use strict';
module.exports=async({p,a,hit,form,field})=>{
  await hit(form.locator('[data-record-steps]'));
  const img=p.locator('[data-views] img');
  const point=async ratio=>{
    await img.waitFor({timeout:20000});
    const {width,height}=await img.boundingBox();
    await img.click({position:{x:width/2,y:height*ratio}});
  };
  const count=n=>p.getByText('기록한 동작 '+n+'개').waitFor();
  await point(.2);
  await count(1);
  await p.locator('[data-fill] input').fill('sample-value-127');
  await hit(p.locator('[data-fill] button'));
  await count(2);
  await point(.65);
  await count(3);
  await p.locator('[data-check] input').fill('42');
  await hit(p.getByText('이 동작으로 후보 검증'));
  await form.locator('[data-clear-steps]').waitFor();
  a.equal(await form.locator('ol li').count(),3);
  a.ok(!(await form.innerText()).includes('sample-value-127'));
  a.equal(await field('expected').inputValue(),'42');
  a.ok(await field('entry').evaluate(e=>e.readOnly));
  a.ok(await field('selector').isHidden());
  await field('repair').check();
};
