'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for (const width of [390,1280]){
      const p=await b.newPage({viewport:{width,height:820},isMobile:width<600,hasTouch:width<600});
      p.setDefaultTimeout(4500);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      const terms=[{id:'1',title:'original',agent:'codex',status:'busy',startedAt:1000,exited:null}];
      const consoles=[{id:7,pids:[7],visible:true}];
      await p.route('**/api/overview*',r=>r.fulfill({json:{terms,
        consoles,live:[{pid:7,sessionId:'active',agent:'codex',status:'busy'}]
      }}));
      await p.route('**/api/console/read?*',r=>r.fulfill({json:{ok:true,lines:['ready']}}));
      await p.goto(app.url);
      await p.waitForFunction(()=>booted&&state.consoles.length===1);
      await p.evaluate(()=>{state.termsView='cards';select({kind:'terms'})});
      await p.waitForFunction(()=>minis[0]?.ws.readyState===1 && document.querySelector('#scr-7')?.textContent==='ready');
      await p.evaluate(()=>{
        const el=document.querySelector('#scr-7');
        window.kept={gen:viewGen,m:minis[0],el};
        el.closest('.card').querySelector('.t').focus({preventScroll:true});
      });
      const refresh=()=>p.evaluate(()=>refreshOverview());
      const stable=()=>p.evaluate(()=>kept.gen===viewGen && kept.el.isConnected &&
        kept.el.closest('.card').contains(document.activeElement) &&
        minis.includes(kept.m) && kept.m.ws.readyState===1);
      terms.push({...terms[0],id:'2',status:'idle'});
      await refresh();
      await p.waitForFunction(()=>minis.some(m=>m.id==='2'&&m.ws.readyState===1));
      assert.ok(await stable());
      await p.evaluate(()=>{window.added=minis.find(m=>m.id==='2')});
      terms.pop();
      await refresh();
      assert.ok(await stable());
      assert.ok(await p.evaluate(()=>added.disposed && !added.host.isConnected));
      terms[0].startedAt++;
      await refresh();
      await p.waitForFunction(()=>kept.m.disposed && minis[0]?.ws.readyState===1);
      assert.ok(await p.evaluate(()=>kept.el.isConnected));
      consoles.pop();
      terms.pop();
      await refresh();
      assert.equal(await p.locator('[data-terms-tab=active] .seg-cnt').textContent(),'0');
      assert.ok(await p.evaluate(()=>!minis.length && !miniView && !kept.el.isConnected));
      assert.deepEqual(errors,[]);
      console.log('PASS preview add, remove, relaunch and last close',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
