'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const app = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [1366,390]) {
      const height=768, touch=width<500;
      const p=await browser.newPage({viewport:{width,height},hasTouch:touch});
      p.setDefaultTimeout(8000);
      await p.goto(app.url);
      await p.waitForFunction(()=>booted);
      await p.evaluate(()=>{
        const b=document.createElement('button');
        b.id='launch';
        b.textContent='삭제';
        b.style.cssText='position:fixed;z-index:2147483646;bottom:20px;right:20px';
        b.onclick=async()=>{
          window.result='waiting';
          window.result=await confirmHubMessage(b.dataset.msg||'이 항목을 삭제할까요?');
        };
        document.body.append(b);
      });
      const b=p.locator('#launch'), dialog=p.locator('.hub-confirm[open]');
      const ok=dialog.locator('[value=ok]');
      if(touch)await b.tap();else await b.click();
      await dialog.waitFor();
      const box=await dialog.boundingBox();
      assert(box.y>height/2 && box.y+box.height<height-32,JSON.stringify(box));
      assert.equal(await p.evaluate(()=>document.activeElement.value),'cancel');
      assert.equal(await p.evaluate(()=>confirmHubMessage('nested')),false);
      await p.keyboard.press('Escape');
      await p.waitForFunction(()=>window.result===false);
      await b.evaluate(el=>el.style.cssText+=';top:10px;left:10px;bottom:auto;right:auto');
      await b.press('Enter');
      await dialog.waitFor();
      const pos=await ok.boundingBox();
      assert(pos.x<170 && pos.y<260,JSON.stringify(pos));
      await ok.click();
      await p.waitForFunction(()=>window.result===true);
      await b.evaluate(el=>el.dataset.msg='긴 내용\n'.repeat(300));
      await b.click();
      await dialog.waitFor();
      await p.setViewportSize({width:340,height:380});
      await p.waitForFunction(()=>{
        const r=document.querySelector('.hub-confirm [value=ok]').getBoundingClientRect();
        return r.bottom<innerHeight && r.right<innerWidth;
      });
      assert(await dialog.locator('p').evaluate(el=>el.offsetHeight>innerHeight));
      await dialog.locator('[value=cancel]').click();
      await p.waitForFunction(()=>window.result===false);
      console.log('PASS',width,box,pos);
    }
  } finally {await browser.close();await app.close();}
})();
