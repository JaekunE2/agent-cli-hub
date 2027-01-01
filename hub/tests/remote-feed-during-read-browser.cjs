'use strict';
const assert=require('node:assert/strict');
process.env.ACH_LANG='en';
require('./phase-fixture.cjs')(()=>{},async({open})=>{
  let resume,socket,delay,arrived,n=0;
  const reads={overview:0,gpu:0,recent:0};
  const id=()=> 'aaaaaaaa-bbbb-cccc-dddd-00000000000'+(n===2?1:2);
  try{
    const p=await open(1280,async p=>{
      await p.routeWebSocket('**/ws/events',ws=>{
        socket=ws;
        ws.send('event: ready\ndata: {"transcript":true}\n\n');
      });
      await p.route('**/api/term/seen',r=>r.fulfill({json:{ok:true}}));
      await p.route('**/api/session/subagents?*',r=>r.fulfill({json:{
        subagents:[1,2,3].map(id=>({id,name:'Helper '+id,agent:'codex',status:'running'}))
      }}));
      await p.addInitScript(()=>{
        if(window!==top || location.pathname!=='/')return;
        history.replaceState(null,'',location.search+'&open=t:2&tab=chat');
        window.HUB_RELAY=window.QUICK_TUNNEL=true;
        localStorage.setItem('ach-session-filter','live');
      });
      await p.route(/\/api\/(overview|recent|gpu)(?:\?|$)/,async r=>{
        const name=new URL(r.request().url()).pathname.slice(5);
        const json={
          overview:{terms:[{id:'2',agent:'codex',title:'t'+n,startedAt:1234,exited:null,status:'busy',subagents:{running:3},sessionId:id()}]},
          recent:{sessions:[{agent:'codex',sessionId:'history',title:'h'+n}]},
          gpu:{gpus:[],sample:n}
        }[name];
        reads[name]++;
        if(Object.values(reads).every(Boolean))arrived?.();
        await delay;
        await r.fulfill({json});
      });
      await p.route('**/api/chat-progress?*',r=>r.fulfill({json:{
        available:true,enabled:true,key:id(),currentId:id(),recent:[{
          requestId:id(),agent:'codex',channel:'terminal',startedAt:Date.now()-30000,status:'running',percent:n===2?63:28,history:[]
        }]
      }}));
      await p.route('**/api/transcript?*',r=>r.fulfill({json:{
        messages:[{role:'user',text:'Start'}],base:0,total:1,rev:1
      }}));
      await p.route('**/api/term/read?*',r=>r.fulfill({json:{
        ok:true,status:'busy',turnActive:true,lines:['Working']
      }}));
    });
    assert.equal(await p.getAttribute('html','lang'),'en');
    await p.waitForFunction(()=>state.chatEventsOnline?.() && !hubReads.size);
    await p.locator('.smart-meter[aria-valuenow="28"]').waitFor();
    await p.waitForFunction(()=>!hubReads.size);
    await p.getByRole('button',{name:'View running subagents (3)',exact:true}).first().waitFor();
    for(const k in reads)reads[k]=0;
    n=1;
    delay=new Promise(done=>resume=done);
    const pending=new Promise((done,fail)=>{
      arrived=done;
      setTimeout(fail,6000,Error('Missing feed requests')).unref();
    });
    await p.evaluate(()=>{void refreshOverview();void refreshRecent();void refreshGpu()});
    await pending;
    n=2;
    for(let i=0;i<20;i++)for(const k in reads)socket.send('event: '+k+'\ndata: {}\n\n');
    await p.waitForFunction(()=>feedChanges.size===3);
    assert.deepEqual(Object.values(reads),[1,1,1]);
    resume();
    await p.locator('.smart-meter[aria-valuenow="63"]').waitFor();
    await p.waitForFunction(()=>state.terms[0].title==='t2' && state.recent[0]?.title==='h2' && state.gpu.sample===2);
    assert.deepEqual(Object.values(reads),[2,2,2]);
    console.log('PASS delayed relay reads catch up once and rebind SMART');
  }finally{resume?.()}
}).catch(e=>{console.error(e);process.exitCode=1});