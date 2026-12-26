'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:390,height:760}});
  const writes=[],errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(4200);
  let version=10;
  const prefs=model=>({byCli:{codex:{account:'demo',model,effort:'high',updatedAt:version}},byAccount:{demo:{agent:'codex',model,effort:'high',updatedAt:version}}});
  let failure=true,server='original';
  await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[],live:[],consoles:[],accountPrefs:prefs(server)}}));
  await p.route('**/api/account-prefs',async r=>{
   if(r.request().method()==='GET')return r.fulfill({json:{ok:true,...prefs(server)}});
   const body=r.request().postDataJSON();
   writes.push([body.model,body.expected?.cli]);
   if(failure)return r.fulfill({status:503,json:{error:'unavailable'}});
   server=body.model;version++;
   await r.fulfill({json:{ok:true,...prefs(server)}});
  });
  await p.goto(app.url+'/#home');
  await p.waitForFunction(()=>booted);
  const save=model=>p.evaluate(async model=>{
   saveAccountPref({account:'demo',cli:'codex',model,effort:'high'});
   await prefsWrite;
  },model);
  const read=()=>p.evaluate(()=>readSavedAccountPref('demo','codex').model);
  await p.evaluate(()=>openNewTermDrawer('D:/demo',null,'codex'));
  const retry=p.locator('.toast-item:not(.toast-out) .toast-act');
  const again=async()=>{
   await retry.click();
   await p.evaluate(()=>prefsWrite);
  };
  await save('typed');
  await p.evaluate(()=>refreshOverview());
  assert.equal(await read(),'typed');
  assert.equal(writes.length,1);
  failure=false;
  await again();
  assert.equal(server,'typed');
  assert.deepEqual(writes,[['typed',undefined],['typed',10]]);
  failure=true;
  await save('pending');
  server='newer';version++;
  await again();
  await p.waitForFunction(()=>readSavedCliDefaults('codex').model==='newer');
  assert.equal(writes.length,3);
  await save('delivered');
  server='delivered';version++;
  await again();
  assert.equal(writes.length,4);
  assert.equal(await read(),server);
  await save('forgotten');
  server='latest';version++;
  await p.evaluate(()=>refreshOverview());
  assert.equal(await read(),server);
  assert.equal(await retry.count(),0);
  assert.equal(writes.length,5);
  assert.deepEqual(errors,[]);
  console.log('PASS failed save, manual retry, remote change and lost receipt');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
