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
      const terms=[{id:'1',agent:'codex',status:'busy',startedAt:1000,exited:null}];
      const rows=Array.from({length:100},(_,i)=>({sessionId:'match'+i,title:'세션 기록 '+i,agent:'codex',mtime:Date.now()-i}));
      await p.route('**/api/recent?*',r=>r.fulfill({json:{sessions:rows}}));
      await p.route('**/api/overview*',r=>r.fulfill({json:{terms,consoles:[],live:[]}}));
      await p.goto(app.url);
      await p.waitForFunction(()=>booted && state.terms.length===1 && state.recent.length===100);
      await p.evaluate(()=>{state.termsTab='recent';select({kind:'terms'});});
      const counters=await p.evaluate(()=>{
        const clock=Date.now, now=clock();
        Date.now=()=>now;
        renderSide(false);
        paintTermsBody();
        const results={side:0,rows:0};
        const origSide=renderSideRows,origRow=recentRowHTML;
        renderSideRows=(...a)=>{results.side++;return origSide(...a)};
        recentRowHTML=(...a)=>{results.rows++;return origRow(...a)};
        try{
          for(let i=0;i<10;i++) {
            if(hubSidebarVisible())renderSide(false);else paintTermsBody();
          }
        }finally{Date.now=clock;renderSideRows=origSide;recentRowHTML=origRow}
        return results;
      });
      assert.deepEqual(counters,{side:0,rows:0});
      const filter=p.locator('#recFilter');
      await filter.focus();
      const linked=p.locator('[data-hresume=match0]');
      await linked.filter({hasText:'이어하기'}).waitFor();
      terms[0].sessionId='match0';
      await p.evaluate(()=>refreshOverview());
      await linked.filter({hasText:'열린 세션'}).waitFor();
      rows[0].title='바뀐 제목';
      rows[0].branch={isBranch:true,parentSessionId:'match2'};
      await p.evaluate(()=>refreshRecent());
      const row=p.locator('#termsBody [data-key="recent:match0"]');
      await row.filter({hasText:'바뀐 제목'}).waitFor();
      await row.locator('.branch').waitFor();
      terms[0].exited=0;
      await p.evaluate(()=>refreshOverview());
      await linked.filter({hasText:'이어하기'}).waitFor();
      assert.ok(await filter.evaluate(el=>el===document.activeElement));
      assert.deepEqual(errors,[]);
      console.log('PASS idle updates and history actions, branch status and focus',width,counters);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
