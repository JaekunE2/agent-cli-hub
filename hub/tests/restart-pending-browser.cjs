'use strict';
const a=require('node:assert/strict');
require('./restart-pending-fixture.cjs')(async({server,open},startup,disk,swap)=>{
  async function get(name){
    const r=await server.api('system/'+name);
    a.equal(r.status,200,name);
    return r.json();
  }
  function hashes(info,pending){
    a.equal(info.runningHash,startup);
    a.equal(info.diskHash,pending?disk:startup);
    a.equal(info.restartPending,pending);
  }
  function inspected(info,pending){
    hashes(info,pending);
    a.equal(info.audit.scope,'payload');
    a(Number.isFinite(Date.parse(info.audit.checkedAt)));
    a.equal(info.mode,'installed');
    a.equal(info.ok,!pending);
    a.deepEqual(info.missing,[]);
    a.deepEqual(info.modified,pending?['runtime/hub-server.exe']:[]);
    a(info.checked>=6);
  }
  async function state(pending){
    hashes(await get('update/preflight'),pending);
    const end=Date.now()+12000;
    let info;
    do{
      info=await get('update');
      if(info.restartPending===pending)break;
      await new Promise(r=>setTimeout(r,250));
    }while(Date.now()<end);
    hashes(info,pending);
    a.equal(info.audit.scope,'update-state');
    a.equal(info.audit.checkedAt,info.checkedAt);
    a.equal(info.local.isGitRepo,false);
  }
  inspected(await get('verify-integrity'),false);
  await state(false);
  const pages=[];
  const fits=async page=>a.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  const badge=(page,text)=>page.locator('#hubUpdateBadgeSlot').filter({hasText:text}).waitFor();
  await swap(async()=>{
    await state(true);
    for(const width of [1280,390]){
      const page=await open(width);
      pages.push(page);
      page.setDefaultTimeout(30000);
      await page.evaluate(()=>select({kind:'appearance',focusSection:'system'}));
      const report=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/system/verify-integrity');
      await page.locator('#btnHubCheck').press('Enter');
      inspected(await (await report).json(),true);
      const root=page.locator('[data-hi-root]');
      await root.getByText(/재시작 필요/).waitFor();
      a.match(await root.innerText(),/runtime\/hub-server\.exe/);
      await fits(page);
      await page.locator('[data-hi-update]').press('Enter');
      await badge(page,'재시작 대기');
      await page.getByRole('alert').filter({hasText:/재시작 필요/}).waitFor();
      await fits(page);
      console.log('PASS installed hash mismatch, manual check, preflight and update badge',width);
    }
  });
  inspected(await get('verify-integrity'),false);
  await state(false);
  for(const page of pages){
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>typeof booted!=='undefined'&&booted);
    await page.evaluate(()=>select({kind:'appearance',focusSection:'hub-update'}));
    await badge(page,'확인 전');
    a.equal(await page.getByText(/재시작 필요/).count(),0);
    await fits(page);
  }
  console.log('PASS restored runtime bytes, audit scopes, matching hashes and cleared badges');
}).catch(e=>{console.error(e);process.exitCode=1});
