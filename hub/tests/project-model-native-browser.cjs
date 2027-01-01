'use strict';
const a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
const scenario=require('./phase-fixture.cjs');
const {seed,editor}=require('./project-model-native-fixture.cjs');
async function test(f,width){
  const ui=await editor(f,width);
  const {field,auto,model,fast,effort,api,create,edit,toggle,page}=ui;
  const {mode,manual,save,cancel,reject}=require('./project-model-native-state.cjs')(ui);
  async function draft(){
    await create();
    await mode(false);
    await field('account').selectOption('qa');
    await model.selectOption('fast-demo');
    await effort.selectOption('high');
    await fast.check();
    await toggle();
    await mode(true);
    if(width===1280){
      a.ok(await auto.evaluate(el=>el.matches(':focus-visible')));
      await page.keyboard.press('Tab');
      a.ok(await ui.dialog.locator(':focus-visible').count());
    }
    await toggle();
    await manual(true);
    await toggle();
  }
  await draft();
  const agent=field('agent');
  for(const name of ['cursor','claude','agy','codex']){
    await agent.selectOption(name);
    a.equal(await auto.isDisabled(),name==='cursor');
    a.equal(await auto.isVisible(),name!=='cursor');
    if(name!=='cursor')await mode(true);
  }
  await cancel(true);
  await draft();
  await save(true);
  console.log('PASS',width,'new project auto-model, CLI support, cancel and save');
  await edit();
  await mode(true);
  await toggle();
  await manual();
  await effort.selectOption('low');
  await fast.check();
  await cancel(false);
  await edit();
  await mode(true);
  await toggle();
  await manual();
  await effort.selectOption('low');
  await fast.check();
  await save(false,'fast','low');
  await edit();
  await manual(true,'low');
  await toggle();
  await reject();
  await mode(true);
  await save(true,undefined,'low');
  await edit();
  await mode(true);
  await toggle();
  await manual(false,'low');
  await fast.check();
  await fast.uncheck();
  await save(false,'default','low');
  await edit();
  await manual(false,'low');
  await fast.check();
  await model.selectOption('plain-demo');
  a.ok(await fast.isDisabled()&&!await fast.isVisible());
  await save(false,undefined,'low','plain-demo');
  await edit();
  await manual(false,'low','plain-demo');
  await cancel(true);
  a.equal((await api('overview')).terms.length,0);
  console.log('PASS',width,'manual restoration, edit cancel, Fast on/off/unsupported, auto clears tier, failed save and retry, fresh read');
}
(async()=>{
  for(const width of [1280,390])await scenario(seed,f=>test(f,width));
})().catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
