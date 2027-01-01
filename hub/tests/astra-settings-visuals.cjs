'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act})=>{
  const writes=[];
  await p.route('**/api/ui-prefs',r=>{
    const req=r.request();
    if(req.method()==='POST')writes.push(req.postDataJSON());
    return r.fulfill({json:{prefs:writes.at(-1)||{}}});
  });
  const pick=async(id,v,key)=>{
    await p.focus(id);
    await p.selectOption(id,v);
    a.ok(await p.locator(id+':focus').count());
    a.equal(await p.evaluate(k=>localStorage.getItem('ach-'+k),key),v);
  };
  await pick('#hubTheme','matrix','theme');
  a.ok(await p.isVisible('#matrixRain'));
  a.ok(await p.isDisabled('#matrixToggle'));
  for(const v of ['soft','still','off','auto']){
    await pick('#matrixRain',v,'matrix-rain');
    a.equal(await p.isHidden('#matrixSample'),v==='off');
  }
  await pick('#hubTheme','neural','theme');
  a.ok(await p.isVisible('#neuralMode'));
  for(const v of ['particle','dendrite','both'])await pick('#neuralMode',v,'neural-mode');
  for(const v of ['still','off','soft','auto'])await pick('#neuralFlow',v,'neural-flow');
  await pick('#hubTheme','light','theme');
  a.ok(await p.isVisible('#hubStyle'));
  await p.press('#hubVfx','End');
  a.ok(await p.locator('#hubVfx:focus-visible').count());
  a.equal(await p.evaluate(()=>localStorage.getItem('ach-vfx')),'off');
  await p.evaluate(()=>{select({kind:'home'});applyTheme('dark');applyTheme('light');select({kind:'appearance'})});
  a.equal(await p.inputValue('#hubVfx'),'off');
  await pick('#hubVfx','subtle','vfx');
  await pick('#hubVfx','vivid','vfx');
  await p.waitForFunction(()=>!uiPrefsWriting);
  for(const [key,vals] of [['vfx',['off','subtle','vivid']],['theme',['matrix','neural','light']]])
    a.deepEqual(writes.map(x=>x[key]).filter(Boolean),vals);
  await act('#hubNavEffect');
  a.ok(await p.isDisabled('#hubNavMove'));
  await act('#hubNavEffect');
  for(let i=0;i<2;i++)await act('#hubNavMove');
};