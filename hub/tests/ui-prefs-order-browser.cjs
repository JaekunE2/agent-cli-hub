'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 const old=Promise.withResolvers(),save=Promise.withResolvers();
 try{
  const ctx=await b.newContext(),writes=[];
  ctx.setDefaultTimeout(5000);
  let prefs={theme:'dark',vfx:'subtle',dormantHours:6,updatedAt:10};
  await ctx.route('**/api/ui-prefs',async r=>{
    if(r.request().method()==='POST'){
     const patch=r.request().postDataJSON();
     writes.push(patch);
     if(writes.length===1)await save.promise;
     prefs={...prefs,...patch,updatedAt:prefs.updatedAt+1};
    }
    await r.fulfill({json:{prefs}});
  });
  const a=await ctx.newPage(),peer=await ctx.newPage();
  for(const p of [a,peer]){
   await p.goto(app.url+'/?open=appearance');
   await p.waitForFunction(()=>booted&&document.querySelector('#dormantHours')?.value==='6');
  }
  const slow=a.waitForRequest('**/api/ui-prefs');
  await a.route('**/api/ui-prefs',async r=>{
   const snapshot=prefs;
   await old.promise;
   await r.fulfill({json:{prefs:snapshot}});
  },{times:1});
  const late=a.evaluate(()=>window.__hubSyncUiPrefs());
  late.catch(()=>{});
  await slow;
  await a.selectOption('#hubTheme','black');
  await a.locator('.settings-index button').filter({hasText:'작업 환경'}).click();
  await a.selectOption('#dormantHours','12');
  await a.selectOption('#dormantHours','9');
  await peer.waitForFunction(()=>document.getElementById('dormantHours').value==='9');
  assert.equal(writes.length,1);
  await a.evaluate(()=>{
   applyRemoteUiPrefs({motion:'off',updatedAt:13});
   applyRemoteUiPrefs({motion:'soft',updatedAt:11});
  });
  save.resolve();
  await a.evaluate(()=>window.__hubSyncUiPrefs());
  assert.equal(await a.inputValue('#motionMode'),'off');
  old.resolve();
  await late;
  assert.deepEqual(writes.map(x=>x.dormantHours),[undefined,9]);
  for(const p of [a,peer]){
   assert.equal(await p.inputValue('#hubTheme'),'black');
   assert.equal(await p.inputValue('#dormantHours'),'9');
  }
  prefs={...prefs,updatedAt:14,theme:'light',dormantHours:4};
  await a.evaluate(()=>window.__hubSyncUiPrefs());
  await a.evaluate(()=>applyRemoteUiPrefs({theme:'dark',dormantHours:3,updatedAt:12}));
  assert.equal(await a.inputValue('#hubTheme'),'light');
  assert.equal(await a.inputValue('#dormantHours'),'4');
  console.log('PASS stale response, serialized changes, peer and slow server clock');
 }finally{old.resolve();save.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
