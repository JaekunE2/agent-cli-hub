'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:1280,height:820}});
    p.setDefaultTimeout(4500);
    await require('./ui-catalog/mock.cjs')(p,app.url,'light');
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.evaluate(()=>{
      state.recentFilter='';
      state.recent=Array.from({length:8},(_,i)=>({sessionId:'history-'+i,agent:'codex',mtime:Date.now()-i*1000,title:'원본 '+i}));
      renderSide(false);
      state.recent[6].title='제목 바뀜';
      renderSide(false);
    });
    const row=p.locator('#side .srow[data-key="recent:history-6"]').first();
    assert.ok((await row.textContent()).includes('제목 바뀜'));
    const stats=await p.evaluate(()=>{
      const now=Date.now();
      state.projects=Array.from({length:40},(_,i)=>({id:'p'+i,name:'프로젝트 '+i,cwd:'D:/demo',tasks:[],termIds:[],versions:[]}));
      state.terms=Array.from({length:60},(_,i)=>({id:String(i),agent:'codex',title:'세션 '+i,
        exited:null,lastActivityAt:now,startedAt:now,sessionId:'id'+i,status:'busy',
        projectTask:{projectId:'p'+(2*(i%20)),taskId:'t'+i}}));
      const raw=projectOfTerm;
      let calls=0;
      projectOfTerm=t=>{calls++;return raw(t)};
      sideOrderMode=()=> 'activity';
      const times=[];
      state.sel={kind:'term',id:'0'};
      for(let i=0;i<4;i++){
        state.sel.id=String(i);
        calls=0;
        const start=performance.now();
        renderSide(false);
        times.push({calls,ms:Math.round(performance.now()-start)});
      }
      const orderIds=Array.from(document.querySelectorAll('#side [data-key^="project:"]'),r=>r.dataset.key);
      const first=orderIds.slice(0,20).every(s=>Number(s.slice(9))%2===0);
      return {times,count:orderIds.length,first};
    });
    assert.equal(stats.count,40);
    assert.equal(stats.first,true);
    assert.ok(stats.times.every(t=>t.calls<=60));
    console.log('PASS sidebar full history and busy projects',stats);
    assert.deepEqual(errors,[]);
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
