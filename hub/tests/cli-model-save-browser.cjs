'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:390,height:740}});
  p.setDefaultTimeout(4200);
  const writes=[], errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(app.url+'/#home');await p.waitForFunction(()=>booted);
  let release;
  const gate=new Promise(r=>release=r);
  const prefs={byAccount:{foo:{model:'old'}},byCli:{claude:{model:'old'}}};
  await p.route('**/api/projects/cli-options',async r=>{
   await gate;
   await r.fulfill({json:{options:{claude:{models:[],efforts:[]}},accountPrefs:prefs}});
  });
  await p.route('**/api/projects/accounts?agent=claude',r=>r.fulfill({json:{accounts:[{id:'foo',label:'Demo'},{id:'bar',label:'Other'}]}}));
  await p.route('**/api/account-prefs',r=>{
   writes.push(r.request().postDataJSON());
   return r.fulfill({json:{ok:true}});
  });
  await p.evaluate(()=>{state.cliOptions=null;syncServerAccountPrefs({byAccount:{bar:{model:'other'}}});openNewTermDrawer('D:/demo',null,'claude')});
  await p.selectOption('#nAccount','foo');
  await p.click('.new-term-options summary');
  const input=p.locator('#nMeHost [name=model]');
  const pick=p.locator('#nMeHost [name=modelPick]');
  await pick.selectOption('__custom__');
  const saved=p.waitForResponse('**/api/account-prefs');
  await input.pressSequentially('demo-model');
  await input.blur();
  await saved;
  await p.waitForFunction(()=>!prefsWrite);
  release();
  await p.waitForFunction(()=>state.cliOptions?.claude);
  const result=await p.evaluate(()=>[readSavedAccountPref('foo','claude').model,readSavedCliDefaults('claude').model]);
  await p.selectOption('#nAccount','bar');
  assert.equal(await input.inputValue(),'other');
  await p.selectOption('#nAccount','foo');
  assert.equal(await input.inputValue(),'demo-model');
  assert.match(await p.textContent('#nModelSummary'),/demo-model/);
  assert.equal(writes.length,1);
  assert.equal(writes[0].account,'foo');
  assert.deepEqual(result,['demo-model','demo-model']);
  assert.deepEqual(errors,[]);
  console.log('PASS custom model saved once to chosen account, stale response ignored and models restored');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
