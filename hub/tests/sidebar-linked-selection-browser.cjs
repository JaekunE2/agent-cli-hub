'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const { app } = await require('./chat-session-fixture')();
  const b = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const mobile of [false,true]) {
      const p = await b.newPage({viewport:{width:mobile?390:1280,height:840},isMobile:mobile,hasTouch:mobile});
      p.setDefaultTimeout(6000);
      const terms = [1,2,3].map(i=>({id:String(i),sessionId:'demo-'+i,agent:'codex',
        startedAt:1000,title:'Test',status:'busy',exited:null}));
      await p.route('**/api/overview*',r=>r.fulfill({json:{terms,consoles:[],live:[]}}));
      await p.goto(app.url+'/?open=session:demo-2&tab=chat');
      await p.waitForFunction(()=>booted && state.sel.id==='demo-2');
      if (mobile) await p.evaluate(()=>setSidebarOpen(true));
      await p.locator('#side .srow[data-key="term:2"]').first().waitFor();
      const keys = () => p.locator('#side .srow.sel:has(.srow-open[aria-current=true])').evaluateAll(rows=>rows.map(e=>e.dataset.key));
      assert.deepEqual(await keys(),['term:2'],'session link');
      await p.locator('#side .srow.sel .srow-open').click();
      assert.equal(await p.evaluate(()=>state.sel.kind),'term');
      if (mobile) await p.evaluate(()=>setSidebarOpen(true));
      const results = await p.evaluate(()=>{
        const selected = () => {
          renderSide(false);
          return [...document.querySelectorAll('#side .srow.sel, #side .srow:has(.srow-open[aria-current])')]
            .map(e=>e.matches('.sel') && e.querySelector('.srow-open[aria-current=true]') && e.dataset.key);
        };
        state.sel={kind:'recent',id:'demo-3'};
        const first=selected();
        [state.terms[0].sessionId,state.terms[2].sessionId]=['demo-3','demo-1'];
        const rebound=selected();
        state.terms.push({...state.terms[0],id:'9',exited:1,status:'exited'});
        state.recentFilter='';
        state.favs=new Set(['term:9']);
        state.features={sidebar:{favoritesInList:true}};
        const duplicate=selected();
        state.favs=new Set(['sid:demo-3']);
        state.features.sidebar.favoritesInList=false;
        const favorite=selected();
        state.favs.clear();
        state.terms=[];
        state.live=[{pid:77,sessionId:'demo-3',agent:'codex',status:'busy'}];
        state.consoles=[{id:'42',title:'Test',pids:[77],visible:true}];
        const consoleRow=selected();
        state.sel={kind:'recent',id:'missing'};
        return [first,rebound,duplicate,favorite,consoleRow,selected()];
      });
      assert.deepEqual(results,[['term:3'],['term:1'],['term:1'],['term:1'],['console:42'],[]]);
    }
    console.log('PASS linked session selection, rebind, favorites and console');
  } finally {await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
