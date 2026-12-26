'use strict';
const {chromium} = require('playwright');
const assert = require('node:assert/strict');

(async()=>{
  const app = await require('./browser-fixture')({list:()=>[], hidden:()=>new Set()});
  const b = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [360,1280]) {
      const p = await b.newPage({viewport:{width,height:866},isMobile:width<500,hasTouch:width<500});
      const errors = [];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(6000);
      await p.goto(app.url+'/?open=appearance');
      await p.selectOption('#hubTheme','matrix');
      await p.locator('.sk-compose-demo textarea').scrollIntoViewIfNeeded();
      await p.waitForTimeout(740);
      const box = p.locator('.sk-compose-demo textarea');
      await box.fill('전송 연습');
      await box.press('Enter');
      assert.equal(await box.inputValue(),'');
      const line=p.locator('.sk-compose-demo .ax-scan');
      await line.waitFor();
      assert(await line.evaluate(e=>e.ariaHidden==='true'&&getComputedStyle(e).pointerEvents==='none'));
      await line.waitFor({state:'detached'});
      await p.locator('[data-fx-test=send]').click();
      await line.waitFor();
      await line.waitFor({state:'detached'});
      await p.locator('.ax-samples summary').press('Enter');
      const copy = p.locator('.ax-samples button').first();
      if (width<500) await copy.tap();
      else await copy.click();
      assert(await p.locator('.ax-fx').count()>=6);
      await p.waitForSelector('.ax-fx',{state:'detached'});
      await p.evaluate(()=>{
        applyVfx('subtle');
        window.hubVfx.emit(80,100,'done');
      });
      assert.equal(await p.locator('.ax-fx').count(),1);
      await p.evaluate(()=>applyVfx('off'));
      await p.waitForSelector('.ax-fx',{state:'detached'});
      assert(!await p.evaluate(()=>window.hubAscii.enabled()));
      await p.evaluate(()=>applyVfx('vivid'));
      await p.emulateMedia({reducedMotion:'reduce'});
      assert(!await p.evaluate(()=>window.hubVfx.emit(80,100,'done')));
      await p.emulateMedia({reducedMotion:'no-preference'});
      await p.selectOption('#hubTheme','light');
      await p.selectOption('#hubStyle','sakuga');
      await p.waitForFunction(()=>window.hubSakuga?.enabled());
      await p.selectOption('#hubTheme','matrix');
      await p.waitForFunction(()=>!document.documentElement.classList.contains('sk-live'));
      assert.equal(await p.locator('sakuga-toggle').count(),0);
      await p.selectOption('#hubTheme','dark');
      await p.waitForFunction(()=>window.hubSakuga?.enabled());
      assert.equal(await p.inputValue('#hubStyle'),'sakuga');
      await p.selectOption('#hubStyle','default');
      assert(!await box.isVisible());
      assert.deepEqual(errors,[]);
    }
    console.log('ASCII motion, keyboard, touch and switching OK');
  } finally { await b.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
