'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')({language:'en'});
  const b=await chromium.launch({args:['--disable-gpu']});
  let resume;
  try{
    const p=await b.newPage({serviceWorkers:'block'});
    p.setDefaultTimeout(5500);
    let socket,delay,arrived,n=0;
    const reads={overview:0,gpu:0,recent:0};
    const id=()=> 'aaaaaaaa-bbbb-cccc-dddd-00000000000'+(n===2?1:2);
    app.ws.on('connection',(ws,req)=>{
      if(!req.url.startsWith('/ws/events'))return;
      socket=ws;
      ws.send('event: ready\ndata: {"transcript":true}\n\n');
    });
    await p.addInitScript(()=>{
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
    await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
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
  }finally{resume?.();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
