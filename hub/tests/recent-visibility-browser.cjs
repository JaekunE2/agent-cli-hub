'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async()=>{
  const project={id:'p',name:'Project',tasks:[{id:'card',lastRun:{termId:'2'}}],
    sessionIds:['old','current'],sessionRuns:['old','current'].map(sessionId=>({taskId:'card',sessionId}))};
  const rows=[
    {sessionId:'probe',cwd:'/tmp/hub-card-retry-1',firstPrompt:'Reply with exactly HUB_CHECK. Use no tools.'},
    {sessionId:'internal',internalSession:true},{sessionId:'hidden'},{sessionId:'hiddenTerm'},
    {sessionId:'unowned',auto:true},{sessionId:'empty-agy',agent:'agy',title:''},
    {sessionId:'app',appSession:true},{sessionId:'old'},{sessionId:'current',projectId:'p'},
    {sessionId:'normal'},{sessionId:'linked'},{sessionId:'normal'},
    {sessionId:'branch',branch:{isBranch:true,parentSessionId:'normal'}},
  ].map((r,i)=>({title:r.sessionId,agent:'codex',mtime:Date.now()-i,...r}));
  const terms=['old','current','linked','hiddenTerm'].map((sessionId,i)=>({id:String(i+1),sessionId,
    agent:'codex',title:sessionId,status:'idle',exited:null,...(i<2&&{projectTask:{projectId:'p',taskId:'card'}})}));
  const groups={groups:[{id:'g',name:'hidden',hidden:true}],assignments:{'sid:hidden':'g','term:4':'g'}};
  const activeApiChats=[{sessionId:'api',title:'answer',agent:'local',status:'working',mtime:Date.now()},rows[1]];
  const fixture=await require('./browser-fixture')({list:()=>[project],hidden:()=>new Set()},(url,req,res)=>{
    const obj={'/api/projects':{projects:[project]},'/api/overview':{terms,activeApiChats,sessionGroups:groups},'/api/recent':{sessions:rows}}[url.pathname];
    if(!obj)return false;
    res.end(JSON.stringify(obj));return true;
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [390,1280]){
      const page=await browser.newPage({viewport:{width,height:844}});
      page.setDefaultTimeout(5500);
      page.on('pageerror',e=>{throw e;});
      await page.goto(fixture.url+'/#home');
      await page.waitForFunction(()=>state.projects.length && state.recent.length && state.terms.length);
      // The recent index arrives before the next visible home widget paint.
      await page.locator('[data-hrecent="normal"]').waitFor();
      const expected=['api','branch','linked','normal'];
      assert.deepEqual(await page.locator('[data-hrecent]').evaluateAll(els=>els.map(el=>el.dataset.hrecent).sort()),expected);
      await page.evaluate(()=>{state.termsTab='recent';return select({kind:'terms'})});
      const ids=()=>page.locator('#termsBody [data-key]').evaluateAll(els=>els.map(el=>el.dataset.key.split(':')[1]).sort());
      assert.deepEqual(await ids(),expected);
      assert.equal(await page.locator('[data-terms-tab=recent] .seg-cnt').textContent(),'4');
      if(width===390)await page.locator('#btnMenu').click();
      await page.locator('[data-toggle-proj-terms]').click();
      assert.deepEqual(await ids(),[...expected,'current'].sort());
      await page.reload();
      await page.waitForFunction(()=>state.showProjectTerms && state.recent.length && state.terms.length && state.projects.length);
      await page.evaluate(()=>{state.sessionGroups.groups[0].hidden=false;state.termsTab='recent';select({kind:'terms'})});
      assert.deepEqual(await ids(),[...expected,'current','hidden','hiddenTerm'].sort());
      const race=await page.evaluate(async()=>{
        const original=api;
        let release;
        const row={sessionId:'gone',agent:'codex',title:'old'};
        try {
          state.recentAgent='codex';
          state.recentByAgent={agy:[{sessionId:'stale',agent:'agy',title:'stale'}]};
          let calls=0;
          api=(route,...rest)=>{
            if (!route.startsWith('/api/recent?')) return original(route,...rest);
            if (++calls===1) return new Promise(resolve=>{release=()=>resolve({sessions:[row]})});
            return Promise.resolve({sessions:[{sessionId:'new',agent:'codex',title:'new'}]});
          };
          const slow=refreshRecent();
          await refreshRecent();
          release();
          await slow;
          const recent=state.recent[0].sessionId;
          const stale=!!recentSession('stale');
          state.activeApiChats=[row];
          state.recentByAgent.agy=[row];
          state.search.sessions=[row];
          forgetRecentSession('gone');
          const kept=state.recentByAgent.codex[0].sessionId;
          // A failed provider refresh must not resurrect its deleted cached rows.
          api=async route=>route.includes('&agent=')?Promise.reject(Error('offline')):{sessions:[]};
          await refreshRecent();
          return [recent,kept,!!recentSession('gone'),state.activeApiChats.length,stale,!!recentSession('new')];
        } finally { api=original; }
      });
      assert.deepEqual(race,['new','new',false,0,false,false]);
      console.log('PASS recent visibility, out-of-order response and cache invalidation',width);
    }
  }finally{await browser.close();await fixture.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
