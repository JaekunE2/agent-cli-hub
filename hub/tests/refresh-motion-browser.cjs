'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./chat-session-fixture');

(async()=>{
  const {app}=await fixture();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage({viewport:{width:390,height:830},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(6000);
    await p.addInitScript(()=>localStorage.setItem('ach-style','sakuga'));
    await p.goto(app.url+'/#home');
    await p.waitForFunction(()=>booted && window.hubSakuga?.enabled());
    await p.evaluate(()=>{
      const g={index:0,totalMB:12288,usedMB:2048,util:73};
      window.draw=patch=>{
        state.gpu={gpus:[Object.assign(g,patch)]};
        updateHomeWidget('homeStats',homeStatsHTML());
      };
      draw();
    });
    await p.locator('.h-stat-gpu .h-stat-val',{hasText:/^73%$/}).waitFor();
    const stats=await p.evaluate(()=>{
      const nodes=[...document.querySelectorAll('#homeStats :is(.h-stat-val,sakuga-dial)')];
      const val=document.querySelector('.h-stat-gpu .h-stat-val');
      const observer=new MutationObserver(()=>{});
      observer.observe(val,{childList:true,subtree:true,characterData:true});
      draw({usedMB:4096});
      draw({usedMB:4096});
      const writes=observer.takeRecords().length;
      observer.disconnect();
      draw({util:76});
      return [nodes.length,nodes.every(n=>n.isConnected),writes,val.textContent];
    });
    assert.deepEqual(stats,[4,true,0,'76%'],'polls update the reading immediately without remounting');
    await p.locator('.h-stat-gpu .h-stat-val',{hasText:'76%'}).waitFor();

    for(const reducedMotion of ['no-preference','reduce']){
      await p.emulateMedia({reducedMotion});
      const read=await p.evaluate(async()=>{
        const host=document.getElementById('homeStats');
        host.replaceChildren();
        draw({util:91});
        await Promise.resolve(); // Let the card insertion observer schedule its first frame.
        const val=host.querySelector('.h-stat-gpu .h-stat-val');
        const entering=val._statFrame!=null;
        draw({util:76});
        const immediate=val.textContent;
        await new Promise(requestAnimationFrame);
        return [entering,immediate,val.textContent];
      });
      assert.deepEqual(read,[reducedMotion==='no-preference','76%','76%'],reducedMotion);
    }
    await p.emulateMedia({reducedMotion:'no-preference'});

    await p.waitForSelector('#homeLists [data-hrecent]');
    assert.deepEqual(await p.evaluate(()=>{
      const host=document.getElementById('homeLists');
      const recent=visibleRecentSessions(state.recentAgent)[0];
      const setAge=minutes=>{
        recent.lastUserAt=Date.now()-minutes*60000;
        updateHomeWidget('homeLists',homeListsHTML());
      };
      setAge(1);
      const cards=[...host.children];
      const time=host.querySelector('[data-hrecent] .m-row-s'), before=time.textContent;
      const observer=new MutationObserver(()=>{});
      observer.observe(host,{subtree:true,childList:true,attributes:true,characterData:true});
      for(let i=0;i<40;i++) updateHomeWidget('homeLists',homeListsHTML());
      const writes=observer.takeRecords().length;
      setAge(2);
      const changes=observer.takeRecords();
      observer.disconnect();
      return [cards.length,cards.every(c=>c.isConnected),time.isConnected,time.textContent!==before,
        writes,changes.map(c=>c.type)];
    }),[3,true,true,true,0,['characterData']]);

    const startedAt=Date.now(),row={startedAt,requestId:'r',status:'running',percent:40,message:'test'};
    let updatedAt=1;
    await p.route('**/api/chat-progress?*',r=>r.fulfill({json:{
      enabled:true,available:true,currentId:'r',updatedAt:updatedAt++,recent:[row]
    }}));
    await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true));
    await p.locator('.smart-meter[aria-valuenow="40"]').waitFor();
    assert.equal(await p.evaluate(async()=>{
      let changes=0;
      const observer=new MutationObserver(rs=>changes+=rs.length);
      for(const el of document.querySelectorAll('.smart-value,.smart-meter,.smart-note'))
        observer.observe(el,{subtree:true,attributes:true,childList:true});
      await ChatProgress.refresh();
      observer.disconnect();
      return changes;
    }),0);
    row.percent=55;
    await p.evaluate(()=>ChatProgress.refresh());
    await p.locator('.smart-meter[aria-valuenow="55"]').waitFor();
    console.log('PASS stable home stats, interrupted count-up, reduced motion and SMART refresh');
  } finally {await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
