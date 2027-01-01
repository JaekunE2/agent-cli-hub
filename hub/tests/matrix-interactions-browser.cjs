'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [320,1320]){
      const p=await b.newPage({viewport:{width,height:820}});
      p.setDefaultTimeout(8000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(app.url+'/?open=appearance');
      await p.selectOption('#hubTheme','matrix');
      const rain=p.locator('#matrixRain'), toggle=p.locator('#matrixToggle');
      await rain.selectOption('soft');
      await toggle.click();
      await p.reload();
      await rain.waitFor();
      assert.equal(await rain.inputValue(),'still');
      await toggle.click();
      assert.equal(await rain.inputValue(),'soft');
      async function changes(selector,moving=true){
        await p.waitForSelector(selector);
        const frame=()=>p.$eval(selector,c=>c.toDataURL());
        const a=await frame();
        if(!moving){
          await p.waitForTimeout(650);
          return a!==await frame();
        }
        await p.waitForFunction(([s,initial])=>{
          const c=document.querySelector(s);
          return c&&c.toDataURL()!==initial;
        },[selector,a],{polling:160,timeout:3500});
        return true;
      }
      assert.ok(await changes('#matrixSample'));
      await p.emulateMedia({reducedMotion:'reduce'});
      await p.waitForSelector('#matrixToggle:disabled');
      await p.emulateMedia({reducedMotion:'no-preference'});
      await p.goto(app.url+'/#home');
      assert.ok(await changes('.ax-land'));
      await p.evaluate(()=>{
        const spacer=document.createElement('div');
        spacer.style.minHeight='300vh';
        document.querySelector('.h-hero').after(spacer);
        spacer.scrollIntoView({block:'end'});
      });
      await p.waitForFunction(()=>document.querySelector('.ax-land').getBoundingClientRect().bottom<0);
      await p.waitForTimeout(250);
      assert.equal(await changes('.ax-land',false),false);
      await p.locator('.ax-land').evaluate(e=>e.scrollIntoView());
      await p.waitForTimeout(250);
      assert.ok(await changes('.ax-land'));
      const open=kind=>p.evaluate(kind=>select({kind}),kind);
      await open('appearance');
      await toggle.click();
      await open('home');
      await p.waitForSelector('.ax-land');
      await open('appearance');
      await toggle.click();
      assert.equal(await rain.inputValue(),'soft');
      assert.deepEqual(errors,[]);
      await p.close();
    }
  } finally {await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
