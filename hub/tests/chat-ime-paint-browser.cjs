'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const app = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},()=>false);
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const p = await browser.newPage({viewport:{width:1600,height:900}});
    p.setDefaultTimeout(8000);
    await p.addInitScript(() => {
      localStorage.setItem('ach-style','sakuga');
      localStorage.setItem('ach-theme','light');
    });
    await p.goto(app.url);
    await p.evaluate(()=>select({kind:'term',id:'1'},'chat'));
    const input = p.locator('[data-chat-prompt]:visible').first();
    await input.focus();
    await p.waitForFunction(()=>window.hubSakuga?.enabled());
    // Isolate input mutations from the splash and navigation animation cleanup.
    await p.waitForSelector('#hubSplash',{state:'detached'});
    await p.waitForFunction(()=>!document.getAnimations().some(a=>a.id==='hub-view-enter'));
    const result = await input.evaluate(async el => {
      SakugaFX.paused = true;
      SakugaFX.advance(3);
      const proto = CanvasRenderingContext2D.prototype;
      const clear = proto.clearRect;
      const areas = [];
      proto.clearRect = function(...args) {
        if(this.canvas.parentNode===document.body) areas.push(args[2]*args[3]);
        return clear.apply(this,args);
      };
      const frame = () => new Promise(requestAnimationFrame);
      const mutations=[];
      const changes = new MutationObserver(list=>mutations.push(...list));
      changes.observe(document.body,{childList:true});
      el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
      for(const text of ['ㅎ','하','한']){
        el.value = text;
        el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,inputType:'insertCompositionText'}));
      }
      await frame();
      SakugaFX.advance(.1);
      const during = areas.length;
      el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'한'}));
      el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'한'}));
      await frame();
      SakugaFX.advance(.05);
      const beforePaint = areas.length;
      await frame();
      SakugaFX.advance(.1);
      proto.clearRect = clear;
      const canvas = document.querySelector('canvas.sakuga-typing');
      const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      for(let i=0;i<5;i++) hubSakuga.caret(el);
      return {text:el.value, during, beforePaint, areas, drawn:pixels.some(Boolean),
        added:mutations.length+changes.takeRecords().length};
    });
    console.log(result);
    assert.equal(result.text,'한');
    assert.equal(result.during,0);
    assert.equal(result.beforePaint,0);
    assert.equal(result.drawn,true);
    assert.equal(result.added,0);
    assert.equal(result.areas.length,1);
    assert.ok(result.areas[0]>0 && result.areas[0]<=256*128);
  } finally { await browser.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
