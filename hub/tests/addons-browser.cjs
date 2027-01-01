'use strict';
const a=require('node:assert/strict');
const run=require('./phase-fixture.cjs');
const {seedBackupArchive}=require('../../scripts/check-native-qa-sweep.cjs');
const mock=require('./addons/mock.cjs');
(async()=>{
  for(const lang of ['en','ko']){
    process.env.ACH_LANG=lang;
    await run(dir=>seedBackupArchive(dir,require('node:crypto').randomUUID()),async({open,data})=>{
      for(const width of [1280,390]){
        let setup;
        const p=await open(width,async page=>{setup=await mock(page)});
        await p.waitForFunction(()=>window.HUB_ADDONS?.getState().loaded);
        a.equal(await p.evaluate(()=>document.documentElement.lang),lang);
        for(const name of ['settings','board','alerts','drive']){
          console.log('Checking',name,lang,width);
          await require('./addons/'+name+'.cjs')(p,setup,data);
          a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
        }
        await p.close();
      }
    });
  }
  console.log('PASS settings, addon gates, CHBook and Drive consent · ko/en 1280/390');
})().catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
