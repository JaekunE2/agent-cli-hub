'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {broadcast}=require('../terminal-output');
const attach=require('../terminal-viewer');
const {WebSocketServer}=require('ws');
(async()=>{
  const t={id:'2',startedAt:1000,clients:new Set(),buf:'ready\r\n',cols:80,rows:24,exited:null};
  const inputs=[],data=[],errors=[],server=new WebSocketServer({noServer:true});
  const hub={terms:new Map([['2',t]]),resizeTerm:()=>false,
    async writeInteractiveTerm(_,text){inputs.push(text);return true}};
  const {app}=await require('./chat-session-fixture')({handleUpgrade(req,sock,head){
    const url=new URL(req.url,'http://localhost');
    if(url.pathname!=='/ws/term'||!url.searchParams.has('start'))return false;
    server.handleUpgrade(req,sock,head,ws=>{
      attach(hub,t,ws,url,{relay:true,readOnly:false,inputError:assert.fail});
      const send=ws.send.bind(ws);
      ws.send=raw=>{
        const msg=JSON.parse(raw);
        if(msg.type==='data')data.push(msg);
        send(raw);
      };
    });
    return true;
  }});
  const b=await chromium.launch({args:['--disable-gpu']});
  const write=data=>{t.buf+=data;broadcast(t,{type:'data',data})};
  try{
    const p=await b.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>errors.push(e.message));
    const wait=async test=>{
      for(let i=0;i<80&&!test();i++)await p.waitForTimeout(35);
      assert.ok(test());
    };
    await p.goto(app.url+'/?open=t:2&tab=screen');
    await p.locator('#termwrap').waitFor();
    await wait(()=>t.clients.size===1);
    const [ws]=t.clients;
    const tab=name=>p.locator('#bar [data-dock-toggle='+name+']').click();
    await tab('chat');
    await wait(()=>ws.deferredScreen);
    for(let i=0;i<500;i++)write('\rupdate '+i);
    write('\r\n\x1b[6nrestored');
    assert.equal(data.length,0);
    await tab('term');
    await p.waitForFunction(()=>document.querySelector('.xterm-rows')?.textContent.includes('restored'));
    assert.equal(data.length,1);
    assert.ok(data[0].replay);
    await p.waitForTimeout(230);
    assert.deepEqual(inputs,[]);
    write('\r\n\x1b[6n');
    await wait(()=>inputs.length>0);
    assert.match(inputs[0],/^\x1b\[\d+;\d+R$/);
    await p.locator('.xterm-helper-textarea').focus();
    await p.keyboard.type('z');
    await wait(()=>inputs.includes('z'));
    assert.deepEqual(inputs.slice(1),['z']);
    assert.deepEqual(errors,[]);
    console.log('PASS hidden output, single replay, live reports and real keys');
  }finally{await b.close();server.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
