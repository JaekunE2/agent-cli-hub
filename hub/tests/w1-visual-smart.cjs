'use strict';
const a=require('node:assert/strict');
require('./terminal-phase-fixture.cjs')('codex',async({open,show,read})=>{
  for(const width of [1280,390]){
    const p=await open(width);
    await p.emulateMedia({reducedMotion:'no-preference'});
    await show(p,'chat');
    const sw=p.locator('.smart-switch[data-ready]:enabled:visible');
    await sw.waitFor();
    await p.evaluate(()=>{
      window.changes=0;
      document.addEventListener('transitionrun',ev=>{
        if(ev.target.matches('.smart-switch i')&&ev.pseudoElement==='::after'&&ev.propertyName==='transform')changes++;
      });
    });
    const get=()=>sw.getAttribute('aria-checked');
    const initial=await get(),next=String(initial!=='true');
    await sw.click();
    await p.waitForFunction(v=>document.querySelector('.smart-switch:enabled')?.getAttribute('aria-checked')===v,next);
    await p.waitForFunction(()=>changes>0);
    await p.waitForTimeout(300);
    await p.evaluate(()=>{
      window.changes=0;
      window.slides=0;
      (function sample(){
        const knob=document.querySelector('.smart-switch i');
        if(knob?.getClientRects().length){
          const matrix=getComputedStyle(knob,'::after').transform;
          const tx=matrix==='none'?0:new DOMMatrixReadOnly(matrix).m41;
          if(tx>0.01&&tx<23.99)slides++;
        }
        requestAnimationFrame(sample);
      })();
    });
    for(let i=0;i<3;i++)for(const tab of ['term','chat']){
      await p.locator('#bar [data-dock-toggle='+tab+']').click();
      // Desktop toggles split panes. Close the old pane to match a mobile tab switch.
      const other=p.locator('#bar [data-dock-toggle='+(tab==='term'?'chat':'term')+']');
      if(await other.getAttribute('aria-pressed')==='true')await other.click();
      await p.locator(tab==='term'?'.xterm-rows:visible':'.chat-scroll:visible').first().waitFor();
      a.equal(await other.getAttribute('aria-pressed'),'false');
      await sw.waitFor();
      a.equal(await get(),next);
    }
    await p.waitForTimeout(300);
    a.deepEqual(await p.evaluate(()=>[changes,slides]),[0,0]);
    a.equal(read('keys'),'');
    console.log('PASS switch click animates, 3 round trips without knob replay',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
