'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const bus=require('../hub-events').createHubEvents();
  const seen=new Set();
  const hub={publishEvent:(type,data)=>{
    if(type==='attention-seen')data.ids.forEach(id=>seen.add(id));
    bus.publish(type,data);
  }};
  const store=require('../attention-seen')(hub);
  const list=[
    {kind:'schedules',id:'a',event:'first',title:'Schedule'},
    {kind:'recent',id:'b',event:'verification',at:12,title:'Report'},
    {kind:'structured',id:'c',event:'question',title:'Input'}
  ];
  const term={id:'1',agent:'codex',exited:null,status:'idle',startedAt:1,lastInputAt:2,turnEndedAt:3,unreadDone:true};
  hub.terms=new Map([['1',term]]);
  hub.termInfo=t=>t;
  const route=require('../routes-sessions').createSessionRoutes(hub).handleSessionRoutes;
  const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    if(u.pathname==='/api/events'){bus.connect(req,res);return true}
    const send=(_,code,data)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(data));return true};
    if(u.pathname==='/api/overview')return send(res,200,{terms:[term],features:{manualUnread:true},attention:list.map(store.identify).filter(item=>!seen.has(item.ackId))});
    if(['/api/attention/seen','/api/term/seen','/api/term/unread'].includes(u.pathname)){
      let s='';for await(const c of req)s+=c;
      const data=JSON.parse(s);
      return route(u.pathname,u,req,res,async()=>data,send,()=>true);
    }
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const open=async width=>{
      const p=await b.newPage({viewport:{width,height:800}});
      p.setDefaultTimeout(6000);
      p.on('pageerror',err=>console.error(err.message));
      await p.goto(f.url);
      await p.waitForFunction(()=>booted && state.terms.length);
      return p;
    };
    const mobile=await open(360),pc=await open(1200);
    await mobile.click('#mobileAttentionJump');
    await pc.evaluate(()=>HUB_OPS.openEventInbox());
    await pc.locator('[data-ib-ack]').first().click();
    const rows=mobile.locator('[data-side-attention]');
    await mobile.waitForFunction(()=>document.querySelectorAll('[data-side-attention]').length===2);
    assert.deepEqual(await rows.locator('.srow-t').allTextContents(),['Input','Report']);
    await pc.evaluate(()=>localStorage.setItem('ach.ackAttention.v1','["recent:b|verification|12"]'));
    await pc.reload();
    await mobile.waitForFunction(()=>document.querySelectorAll('[data-side-attention]').length===1);
    await mobile.reload();
    await mobile.waitForFunction(()=>booted&&state.attention.length===1);
    assert.equal(await mobile.evaluate(()=>state.attention[0].kind),'structured');
    await mobile.evaluate(()=>termPendingDone.set('1',setTimeout(()=>{},5000)));
    await pc.evaluate(()=>api('/api/term/seen',{method:'POST',body:{id:'1',at:4}}));
    await mobile.waitForFunction(()=>!termPendingDone.has('1')&&!state.unreadTerms.has('1'));
    await mobile.evaluate(()=>refreshOverview());
    assert.equal(await mobile.evaluate(()=>state.unreadTerms.has('1')),false);
    await pc.evaluate(()=>completionReadAction(state.terms[0]).onClick());
    await mobile.waitForFunction(()=>state.unreadTerms.has('1')&&state.terms[0].manualUnread);
    await mobile.evaluate(()=>completionReadAction(state.terms[0]).onClick());
    await pc.waitForFunction(()=>!state.unreadTerms.has('1')&&!state.terms[0].manualUnread);
    term.turnEndedAt=5;
    const stale=await mobile.evaluate(()=>api('/api/term/unread',{method:'POST',body:{id:'1',startedAt:1,doneAt:3}}));
    assert.ok(stale.error);
    await mobile.evaluate(()=>refreshOverview());
    assert.equal(await mobile.evaluate(()=>state.unreadTerms.has('1')),true);
    const muted=await pc.evaluate(()=>{
      state.sessionGroups={groups:[{id:'a',muteCompletion:true}],assignments:{'term:1':'a'}};
      const t={...state.terms[0],turnEndedAt:100000,seenAt:1};
      let popups=0;
      const show=toast;
      toast=()=>popups++;
      try{fireTermDoneNotice(t,'idle');}finally{toast=show;}
      return [popups,state.unreadTerms.has('1')];
    });
    assert.deepEqual(muted,[0,true]);
    console.log('PASS sync, legacy migration, reload, live question and completion');
  }finally{await b.close();await f.close()}
})();
