'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [1198,390]){
      const p=await browser.newPage({viewport:{width,height:760}});
      p.setDefaultTimeout(6000);
      const stats={cpuPct:28};
      const gpus=[0,33,60,0].map((util,index)=>({
        key:'box:'+index,index,host:'box',name:'RTX',util,
        usedMB:[190,160,160,110][index],totalMB:1000,tempC:65
      }));
      const data={gpus,servers:[{id:'box',name:'Remote',enabled:true,reachable:true,hostStats:stats}]};
      await p.route('**/api/gpu',r=>r.fulfill({json:data}));
      await p.goto(app.url);
      await p.waitForFunction(()=>booted);
      await p.evaluate(async()=>{
        applyStyle('sakuga');hubMotion.setMotion('standard');hubVfx.setLevel('vivid');
        await refreshGpu();await select({kind:'gpu'});
      });
      await p.locator('[role=tab][data-gtab=devices]').click();
      await p.locator('sakuga-dial').first().waitFor();
      await p.waitForTimeout(360);
      await p.evaluate(()=>{
        const row=document.querySelector('[data-device-row="box:2"]');
        window.gauges=[...document.querySelectorAll('.gpu-list .ubar i, .gpu-list sakuga-dial')];
        window.link=row.querySelector('[data-gdev]');
        link.focus();
      });
      stats.cpuPct++;
      gpus[0].tempC++;
      await p.evaluate(()=>refreshGpu());
      assert.deepEqual(await p.evaluate(()=>[
        gauges.filter(el=>el.isConnected).length,link===document.activeElement,
        gauges.some(el=>el.getAnimations().some(a=>a.animationName==='sakuga-fill'))
      ]),[12,true,false]);
      gpus[2].util=72;
      await p.evaluate(()=>refreshGpu());
      assert.ok(await p.evaluate(()=>gauges.every(el=>el.isConnected)));
      const bars=p.locator('[data-device-row="box:2"] .ubar i');
      assert.deepEqual(await bars.evaluateAll(els=>els.map(el=>el.style.width)),['72%','16%']);
      console.log('PASS stable GPU readings',width);
      await p.close();
    }
  } finally {await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
