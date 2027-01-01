'use strict';
const a=require('node:assert/strict');
module.exports=async(p,press)=>{
  const loc=s=>p.locator(s+':visible');
  await press(loc('#bar [data-dock-toggle=term]'));
  const input=p.locator('#tin');
  await input.waitFor({state:'attached'});
  if(!await input.isVisible())await press(loc('#tDockToggle'));
  await input.fill('터미널 초안');
  for(const id of ['#tDockToggle','#btnTuiKeys']){
    const b=loc(id),before=await b.getAttribute('aria-expanded');
    await press(b);
    a.notEqual(await b.getAttribute('aria-expanded'),before);
    await press(b);
    a.equal(await b.getAttribute('aria-expanded'),before);
  }
  await press(loc('[data-term-attach]'));
  await loc('[data-term-browse]').press('Escape');
  a.equal(await p.locator('[data-term-files]').isVisible(),false);
  a.equal(await input.inputValue(),'터미널 초안');
  if(p.viewportSize().width===390)a.ok(await loc('.term-dock button').evaluateAll(bs=>
    bs.every(b=>b.offsetWidth>=40&&b.offsetHeight>=40)));
  await require('./astra-chat-structured.cjs')(p,press);
};
