'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async()=>{
  const app = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [320,1280]) {
      const p = await b.newPage({viewport:{width,height:840},colorScheme:'light'});
      const errors = [];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(6000);
      await p.goto(app.url+'/?open=appearance');
      await p.waitForSelector('#hubTheme');
      assert.equal(await p.locator('#hubStyle [value=ascii]').count(),0);
      await p.evaluate(()=>openCommandPalette());
      await p.fill('#cmdkIn','매트릭스');
      await p.locator('.cmdk-item').filter({hasText:'매트릭스 테마'}).first().click();
      assert.equal(await p.inputValue('#hubTheme'),'matrix');
      assert.equal(await p.evaluate(()=>localStorage.getItem('ach-theme')),'matrix');
      const rain=p.locator('#matrixRain');
      await rain.selectOption('off');
      await p.waitForSelector('.ax-rain',{state:'detached'});
      await rain.selectOption('soft');
      await p.waitForSelector('.ax-rain');
      await p.reload();
      await rain.waitFor();
      assert.equal(await rain.inputValue(),'soft');
      const toggle=p.locator('#matrixToggle');
      await toggle.press('Enter');
      assert.equal(await rain.inputValue(),'still');
      assert.equal(await toggle.getAttribute('data-play'),'true');
      await toggle.click();
      assert.equal(await rain.inputValue(),'soft');
      await p.click('#hubNavEffect');
      assert(await p.evaluate(()=>!window.hubAscii.enabled() && !window.hubVfx.emit(20,50,'click')));
      assert.equal(await p.locator('.ax-rain').count(),1);
      await p.click('#hubNavEffect');
      await p.evaluate(()=>{
        const el=document.createElement('input');
        el.type='range';
        document.querySelector('#matrixRain').parentElement.append(el);
        el.focus();
        el.dispatchEvent(new Event('input',{bubbles:true}));
      });
      await p.waitForTimeout(180);
      assert(await p.evaluate(()=>!window.SakugaFX && window.hubAscii.enabled()));
      await p.selectOption('#hubTheme','dark');
      await p.evaluate(()=>cycleTheme());
      assert.equal(await p.inputValue('#hubTheme'),'matrix');
      await p.evaluate(()=>cycleTheme());
      assert.equal(await p.inputValue('#hubTheme'),'black');
      await p.evaluate(()=>cycleTheme());
      assert.equal(await p.inputValue('#hubTheme'),'neural');
      await p.evaluate(()=>cycleTheme());
      assert.equal(await p.inputValue('#hubTheme'),'system');
      assert.equal(await p.locator('.ax-scan,.ax-rain,.ax-land,.ax-fx').count(),0);
      assert(await rain.isHidden());
      assert.deepEqual(errors,[]);
    }
    console.log('Matrix menu, persistence, input and effects OK');
  } finally {await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
