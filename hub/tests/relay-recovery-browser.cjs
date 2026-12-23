'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const receipts=[],sends=[];
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(!['/api/term/send','/api/term/delivery'].includes(url.pathname))return false;
    let raw='';
    for await(const part of req)raw+=part;
    const id=JSON.parse(raw).deliveryId;
    if(url.pathname.endsWith('/send'))sends.push(id);
    else receipts.push(id);
    if(receipts.length<7)res.writeHead(503).end();
    else res.end(JSON.stringify({ok:true,replayed:true}));
    return true;
  });
  let events=0;
  app.ws.on('connection',(ws,req)=>{
    if(!req.url.startsWith('/ws/events'))return;
    events++;
    ws.send('event: ready\ndata: {}\n\n');
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage();
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{window.HUB_RELAY=window.QUICK_TUNNEL=true});
    await p.goto(app.url+'/?t=fixture');
    await p.waitForFunction(()=>booted);
    await p.waitForTimeout(400);
    assert.equal(events,1);
    for(const event of ['online','pageshow']){
      const before=events;
      await p.evaluate(type=>window.dispatchEvent(type==='online'?new Event(type):new PageTransitionEvent(type,{persisted:true})),event);
      for(let n=0;n<40&&before===events;n++)await p.waitForTimeout(50);
      assert.equal(events,before+1);
    }
    const reply=await p.evaluate(()=>{
      Object.assign(state.features,{deliveryReceipts:true,deliveryLookup:true});
      return api('/api/term/send',{method:'POST',body:{id:'2',text:'fixture',expectedStartedAt:123,submit:true}});
    });
    assert(reply.replayed);
    assert.equal(receipts.length,7);
    assert.equal(sends.length,2);
    assert(sends[0]&&[...sends,...receipts].every(id=>id===sends[0]));
    assert.deepEqual(errors,[]);
    console.log('PASS relay wake, restored page, delayed receipt with one delivery id');
  }finally{await b.close();await app.close()}
})()
