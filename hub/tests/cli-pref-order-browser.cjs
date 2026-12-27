'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage(),errors=[],writes=[];
  p.setDefaultTimeout(4800);
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(app.url+'/#home');await p.waitForFunction(()=>booted);
  let release;
  const gate=new Promise(r=>release=r);
  await p.route('**/api/projects/cli-options',async r=>{
   await gate;
   await r.fulfill({json:{options:{claude:{models:[]}},accountPrefs:{byCli:{claude:{model:'old'}}}}});
  });
  await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[],live:[],consoles:[],
   accountPrefs:{byCli:{claude:{model:'new'}}}}}));
  await p.route('**/api/account-prefs',async r=>{
   const model=r.request().postDataJSON().model;
   if(model==='first')await new Promise(done=>setTimeout(done,130));
   writes.push(model);
   await r.fulfill({json:{ok:true}});
  });
  await p.evaluate(()=>{state.cliOptions=null;openNewTermDrawer('D:/work',null,'claude')});
  await p.click('.new-term-options summary');
  await p.selectOption('#nMeHost [name=modelPick]','__custom__');
  const input=p.locator('#nMeHost [name=model]');
  await input.focus();
  await p.evaluate(()=>refreshOverview());
  release();
  await p.waitForFunction(()=>state.cliOptions?.claude);
  assert.ok(await input.isVisible());
  assert.ok(await input.evaluate(el=>el===document.activeElement));
  assert.equal(await p.evaluate(()=>readSavedCliDefaults('claude').model),'new');
  assert.deepEqual(writes,[]);
  await p.evaluate(async()=>{
   saveAccountPref({model:'first'});
   saveAccountPref({model:'last'});
   await refreshOverview();
   await prefsWrite;
  });
  assert.deepEqual(writes,['first','last']);
  assert.equal(await p.evaluate(()=>readSavedCliDefaults('claude').model),'last');
  await p.evaluate(()=>refreshOverview());
  assert.equal(await p.evaluate(()=>readSavedCliDefaults('claude').model),'new');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#nMeHost',{state:'detached'});
  await p.evaluate(()=>{state.cliOptions=null;openNewTermDrawer('D:/work',null,'claude')});
  await p.waitForFunction(()=>state.cliOptions?.claude);
  assert.equal(await input.inputValue(),'old');
  assert.match(await p.textContent('#nModelSummary'),/old/);
  assert.deepEqual(errors,[]);
  console.log('PASS focused model field, read order, sequential saves and later refresh');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
