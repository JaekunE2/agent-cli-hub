'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  let probes=0,polls=0,answer=true;
  const inputs=[],errors=[];
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    if(url.pathname!=='/api/term/stream')return false;
    polls++;
    res.end(JSON.stringify({cursor:'1',cols:80,rows:24,data:'ready',reset:true}));
    return true;
  });
  app.ws.on('connection',(socket,req)=>{
    if(!req.url.startsWith('/ws/term?')||req.url.includes('preview'))return;
    socket.send(JSON.stringify({type:'resize',cols:80,rows:24,relayHeartbeat:true}));
    socket.on('message',raw=>{
      const msg=JSON.parse(raw);
      if(msg.type==='input')inputs.push(msg);
      if(msg.type!=='viewer'||!msg.probe)return;
      probes++;
      if(answer)socket.send(JSON.stringify({type:'viewer-ack'}));
    });
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage();
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{
      const interval=window.setInterval;
      window.setInterval=(fn,ms,...args)=>interval(fn,ms===10000 && document.querySelector('#termwrap') ? 250 : ms,...args);
    });
    await p.goto(app.url+'/?t=fixture&open=t:2&tab=screen');
    const wait=async done=>{
      for(let i=0;i<120&&!done();i++)await p.waitForTimeout(75);
      assert(done());
    };
    await wait(()=>probes>=4);
    assert.equal(polls,0);
    answer=false;
    await wait(()=>polls>0);
    assert.equal(inputs.length,0);
    assert.deepEqual(errors,[]);
    console.log('PASS connected relay, stalled remote viewer and HTTP fallback');
  }finally{await browser.close();await app.close()}
})()
