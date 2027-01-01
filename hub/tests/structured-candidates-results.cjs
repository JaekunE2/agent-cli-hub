'use strict';
const a=require('node:assert/strict');
module.exports=async({page,chat,writes,hit,server,post,git,save,head})=>{
  await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-candidates-results]')?.dataset.render||'null')?.state==='done',null,{timeout:70000});
  const route='projects/candidates?sid='+chat.id;
  const {run}=await (await server.api(route)).json();
  a.equal(run.state,'done');
  a.deepEqual(run.candidates.map(c=>c.check),['fail','pass'],run.candidates.map(c=>c.error||c.state).join(', '));
  const [bad,good]=run.candidates;
  for(const c of [bad,good]){
    a.equal(c.screen.passed,c===good);
    a.deepEqual(c.screen.devices.map(d=>[d.device,d.passed]),[['desktop',c===good],['mobile',c===good]]);
  }
  const images=page.locator('.candidate-screens img');
  await images.nth(3).waitFor({state:'attached'});
  await page.waitForFunction(()=>[...document.querySelectorAll('.candidate-screens img')].every(i=>i.complete&&i.naturalWidth));
  a.equal(await images.count(),4);
  for(const device of ['mobile','desktop']){
    await hit(page.locator('[data-screen-device='+device+']'));
    a.equal(await page.locator('.candidate-screens [data-screen='+device+'] img:visible').count(),2);
  }
  const apply=page.locator('[data-candidate-apply]');
  a.equal(await apply.count(),1);
  a.equal(await apply.getAttribute('data-candidate-apply'),good.id);
  a.ok(await apply.isEnabled());
  a.equal(writes.length,0);
  a.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
    [...document.querySelectorAll('.drw-body')].every(e=>e.scrollWidth<=e.clientWidth+1)),'Candidate drawer overflow');
  const attempt=c=>post(route,{action:'apply',id:run.id,candidateId:c.id});
  a.equal((await attempt(bad)).status,409);
  save('running');
  try{a.equal((await attempt(good)).status,409)}finally{save('idle')}
  a.equal(git('rev-parse','HEAD'),head);
  a.match(git('show','HEAD:web/index.html'),/original/);
  await page.keyboard.press('Escape');
  await apply.waitFor({state:'detached'});
};
