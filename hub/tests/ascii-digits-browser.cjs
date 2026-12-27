'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

(async()=>{
  const app = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [320,390,1320]) {
      const p = await b.newPage({viewport:{width,height:840},isMobile:width<500,hasTouch:width<500});
      p.setDefaultTimeout(6000);
      await p.goto(app.url+'/?open=appearance');
      await p.selectOption('#hubTheme','matrix');
      const input = p.locator('.sk-compose-demo textarea');
      await input.fill('한글 12% / git diff');
      assert.equal(await input.inputValue(),'한글 12% / git diff');
      assert(await p.locator('.ax-samples b').evaluateAll(items=>
        items.length>0 && items.every(e=>/^[0-9\s]+$/.test(e.textContent))));
      await p.goto(app.url+'/#home');
      await p.waitForSelector('.ax-land');
      const checks = await p.evaluate(()=>{
        const $ = s=>document.querySelector(s);
        const rain=$('.ax-rain');
        const icons = Object.values(UI_ICO).map(html=>{
          const t=document.createElement('template');
          t.innerHTML=html;
          return t.content.querySelector('.ico')?.dataset.ascii;
        });
        return {
          icons:icons.length>=60 && icons.every(s=>/^[0-9 \n]+$/.test(s) && s.split('\n').length===5),
          scene:/^[0-9\s]+$/.test($('.ax-word').textContent),
          status:[...document.querySelectorAll('.srv-pip')].every(e=>getComputedStyle(e).maskImage==='none'),
          field:rain.ariaHidden==='true' && getComputedStyle(rain).pointerEvents==='none',
          edges:!getComputedStyle($('#view')).backgroundImage.includes('010010'),
          small:parseFloat(getComputedStyle($('.ico[data-ascii]'),'::before').fontSize)<=5
        };
      });
      for (const [key,ok] of Object.entries(checks)) assert(ok,key+' '+width);
      await p.evaluate(()=>select({kind:'apps'}));
      const icon = p.locator('.app-tile-main .snav-ico').first();
      await icon.waitFor({state:'attached'});
      assert(await icon.evaluate(e=>/[018]{2}/.test(getComputedStyle(e,'::before').content)));
      await p.evaluate(()=>applyTheme('dark'));
      for (const style of ['default','sakuga']) {
        await p.evaluate(style=>applyStyle(style),style);
        assert.equal(await p.locator('.ax-land,.ax-rain').count(),0);
        assert(!await p.locator('#view').evaluate(e=>getComputedStyle(e).backgroundImage.includes('010010')));
        assert.equal(await p.locator('.ico[data-ascii] svg:visible').first().evaluate(e=>getComputedStyle(e).visibility),'visible');
      }
    }
    console.log('ASCII digit graphics and theme isolation OK');
  } finally { await b.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
