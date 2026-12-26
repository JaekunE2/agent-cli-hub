'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {WebSocketServer}=require('ws');
const {writeInteractiveTerm}=require('../interactive-term-input');
const attach=require('../terminal-viewer');

(async()=>{
  const t={id:'2',startedAt:1000,clients:new Set(),buf:'ready\r\n',cols:80,rows:24,exited:null};
  const writes=[],errors=[],server=new WebSocketServer({noServer:true});
  let gate,enter;
  const hub={terms:new Map([[t.id,t]]),resizeTerm:()=>false,touchUserInput(){},
    writeInteractiveTerm:(...args)=>writeInteractiveTerm(hub,...args),
    workspaceExecution:{guardTerm:async()=>{if(gate)await gate.promise}}};
  const q=require('../pty-write-queue')(hub,hub.terms,async(_,body)=>{
    writes.push(body.data);
    return {ok:true};
  });
  t.proc={write:(...args)=>q.write(t,...args)};
  const {app}=await require('./chat-session-fixture')({handleUpgrade(req,sock,head){
    const url=new URL(req.url,'http://localhost');
    if(url.pathname!=='/ws/term'||!url.searchParams.has('start'))return false;
    server.handleUpgrade(req,sock,head,ws=>{
      attach(hub,t,ws,url,{relay:true,inputError:e=>errors.push(e)});
      ws.on('message',raw=>{if(JSON.parse(raw).data==='\r')enter=true});
    });
    return true;
  }});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1280]){
      const p=await b.newPage({viewport:{width,height:840},isMobile:width===390});
      p.setDefaultTimeout(7000);
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(app.url+'/?open=t:2&tab=screen');
      await p.locator('.xterm-helper-textarea').focus();
      const wait=async check=>{
        for(let i=0;i<80&&!check();i++)await p.waitForTimeout(40);
        assert.ok(check());
      };
      await wait(()=>t.clients.size===1);
      writes.length=0;
      gate=Promise.withResolvers();
      enter=false;
      await p.keyboard.type('git status ');
      await p.keyboard.insertText('한글');
      await p.keyboard.press('Enter');
      await wait(()=>enter);
      assert.equal(writes.length,0);
      gate.resolve();
      await wait(()=>writes.includes('\r'));
      assert.equal(writes.join(''),'git status 한글\r');
      assert.equal(writes.at(-1),'\r');
      assert.ok(writes.length<=4);
      assert.deepEqual(errors,[]);
      console.log('PASS ordered terminal input',width,writes.length);
      await p.close();
      await wait(()=>!t.clients.size);
    }
  }finally{gate?.resolve();await b.close();server.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
