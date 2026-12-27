'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {WebSocketServer}=require('ws');
const fixture=require('./chat-session-fixture');
const events=require('../hub-events').createHubEvents();
const wss=new WebSocketServer({noServer:true});

(async()=>{
  const {app,data}=await fixture({handleUpgrade(req,socket,head){
    if(req.url!=='/ws/events')return false;
    wss.handleUpgrade(req,socket,head,events.connectSocket);
    return true;
  }});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:800}});
    const errors=[];
    let reads=0,sse=0;
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{
      const path=new URL(r.url()).pathname;
      if(path==='/api/events')sse++;
      if(path==='/api/transcript')reads++;
    });
    await p.addInitScript(()=>{window.QUICK_TUNNEL=true});
    await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
    await p.waitForFunction(()=>state.chatEventsOnline?.());
    await p.locator('.chat-live-pre').waitFor();
    const sessionId=await p.evaluate(async()=>{
      await document.querySelector('.chat-scroll')._triggerPoll();
      return currentSessionId();
    });
    reads=0;
    events.publish('transcript',{sessionId:'other'});
    await p.waitForTimeout(250);
    assert.equal(reads,0);
    data.messages.push({role:'assistant',text:'Quick events test'});
    const start=performance.now();
    for(let i=0;i<20;i++)events.publish('transcript',{sessionId});
    await p.getByText('Quick events test',{exact:true}).waitFor({timeout:1300});
    console.log('Quick burst visible in',Math.round(performance.now()-start),'ms');
    await p.waitForTimeout(300);
    assert.equal(reads,1);
    data.messages.push({role:'assistant',text:'Fallback message'});
    for(const socket of wss.clients)socket.close();
    await p.waitForFunction(()=>!state.chatEventsOnline());
    await p.getByText('Fallback message',{exact:true}).waitFor({timeout:1500});
    await p.waitForFunction(()=>state.chatEventsOnline(),null,{timeout:8000});
    assert.equal(sse,0);
    assert.deepEqual(errors,[]);
    console.log('PASS mobile events, batching, disconnect and reconnect');
  }finally{
    await browser.close();
    wss.close();
    await app.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
