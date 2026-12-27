'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage(),errors=[],streams=[];
    p.setDefaultTimeout(5500);
    p.on('pageerror',err=>errors.push(err.message));
    p.on('websocket',ws=>{
      const u=new URL(ws.url());
      if(u.pathname==='/ws/term'&&!u.searchParams.has('answer')&&!u.searchParams.has('preview'))streams.push(ws);
    });
    await p.goto(app.url+'/?open=t:2&tab=screen');
    const leave=()=>p.evaluate(()=>select({kind:'terms'}));
    const enter=()=>p.evaluate(()=>select({kind:'term',id:'2'},'screen'));
    for(let i=0;i<10;i++){
      if(i)await enter();
      await p.waitForFunction(()=>themedTerminals.size===1&&[...themedTerminals][0].buffer.active.getLine(0)?.translateToString(true)==='test terminal');
      assert.equal(new URL(streams.at(-1).url()).searchParams.get('start'),'1000');
      await leave();
      assert.equal(await p.evaluate(()=>themedTerminals.size),0);
    }
    for(let i=0;i<40&&!streams.every(ws=>ws.isClosed());i++)await p.waitForTimeout(30);
    assert.equal(streams.length,10);
    assert.ok(streams.every(ws=>ws.isClosed()));
    await p.evaluate(()=>{
      const Native=WebSocket;
      window.pending=0;
      window.WebSocket=class extends Native{
        constructor(url,...args){
          if(!url.includes('/ws/term?'))return new Native(url,...args);
          window.pending++;
          return {readyState:0,close(){window.pending--}};
        }
      };
    });
    await enter();
    assert.equal(await p.evaluate(()=>pending),1);
    await leave();
    assert.equal(await p.evaluate(()=>pending),0);
    assert.deepEqual(errors,[]);
    console.log('PASS ten viewers, theme registry and pending connection released');
  }finally{await b.close();await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
