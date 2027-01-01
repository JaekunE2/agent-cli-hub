'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const seed=require('./schedule-legacy-seed.cjs');
const relay=async p=>{
  await p.addInitScript(()=>{window.HUB_RELAY=true});
  await p.route(url=>url.pathname.startsWith('/api/schedules'),r=>{
    const req=r.request();
    if(new URL(req.url()).origin!==new URL(p.url()).origin)return r.abort();
    return r.fallback({headers:{...req.headers(),'x-real-ip':'192.0.2.1'}});
  });
};
require('./phase-fixture.cjs')(seed,async f=>{
  const {initial,read}=f.data;
  const failures=[];
  for(const width of [1280,390]){
    for(const remote of [false,true]){
      const p=await f.open(width,remote?relay:null,width===390);
      const reply=p.waitForResponse(r=>r.url().endsWith('/api/schedules'));
      await p.evaluate(()=>select({kind:'schedules'}));
      const body=await (await reply).json();
      a.equal(body.capabilities.readOnly,remote);
      const cards=p.locator('.schedule-card');
      await cards.nth(4).waitFor();
      if(remote){
        a.doesNotMatch(JSON.stringify(body),/private-|verificationRoot|fallbackAccountId|settingsReviewRequired|activationRequired/);
        a.equal(await cards.locator('[data-schedule-action=edit]').count(),0);
      }
      const snapshot=[];
      for(const [i,s] of initial.schedules.entries()){
        const card=cards.filter({has:p.getByRole('heading',{name:s.name,exact:true})});
        const active=await card.locator('.schedule-row:first-child .schedule-badge.ok').count();
        const timer=await card.locator('.schedule-countdown').count();
        if(i===3){a.equal(active,1);a.equal(timer,1)}
        else if(active||timer)failures.push({width,remote,name:s.name,active,timer});
        if(!remote&&i<2)a.ok(await card.locator('[data-schedule-action=run]').isDisabled());
        snapshot.push({active,timer});
      }
      console.log(width,remote?'remote':'local','active/timer',snapshot.map(s=>s.active+'/'+s.timer).join(','));
      await require('./schedule-legacy-filters.cjs')({p,remote,initial,body,width,cards});
      a.deepEqual(read(),initial);
      await p.close();
    }
  }
  a.equal(fs.existsSync(f.dir+'/ran.txt'),false);
  a.deepEqual(failures,[],'Legacy timers may not claim active delivery before migration');
},{schedules:true}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1});
