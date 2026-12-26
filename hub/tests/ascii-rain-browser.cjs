'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [360,1366]){
      const p=await b.newPage({viewport:{width,height:800},colorScheme:'light'});
      p.setDefaultTimeout(6000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(app.url+'/#home');
      await p.waitForFunction(()=>typeof booted!=='undefined' && booted);
      await p.evaluate(()=>{applyTheme('matrix');applyNavEffect('full');applyVfx('vivid');});
      const canvas=p.locator('canvas.ax-land');
      await canvas.waitFor();
      await p.waitForSelector('#hubSplash',{state:'detached'});
      assert(await canvas.evaluate(e=>{
        const pixels=e.getContext('2d').getImageData(0,0,e.width,e.height).data;
        let green=0,white=0;
        for(let i=0;i<pixels.length;i+=4){
          if(pixels[i+3]<90)continue;
          if(pixels[i+1]>pixels[i]*1.5)green++;
          if(pixels[i]>190&&pixels[i+1]>210)white++;
        }
        return green>50 && white>0;
      }));
      async function moves(){
        const sample=()=>canvas.evaluate(e=>e.toDataURL());
        const first=await sample();
        await p.waitForTimeout(380);
        return first!==await sample();
      }
      assert(await moves());
      await p.emulateMedia({reducedMotion:'reduce'});
      await p.waitForTimeout(140);
      assert(!await moves());
      await p.emulateMedia({reducedMotion:'no-preference'});
      await p.evaluate(()=>applyVfx('off'));
      assert(!await moves());
      await p.evaluate(()=>applyVfx('vivid'));
      assert(await moves());
      await p.evaluate(()=>{applyNavEffect('plain');applyMatrixRain('soft')});
      assert(await moves());
      await p.evaluate(()=>applyMatrixRain('still'));
      assert(!await moves());
      await p.evaluate(()=>applyMatrixRain('off'));
      assert.equal(await p.locator('.ax-land,.ax-rain').count(),0);
      assert(await p.locator('.ax-word').isVisible());
      await p.evaluate(()=>{applyMatrixRain('auto');applyTheme('dark')});
      assert.equal(await p.locator('.ax-land,.ax-rain').count(),0);
      assert.deepEqual(errors,[]);
      console.log('Matrix rain, pause, cleanup OK',width);
    }
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
