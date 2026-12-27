'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const changed={status:409,json:{code:'TERMINAL_CHANGED',delivery:'not-sent',error:'replaced'}};
  try{
    for(const mode of ['read','resize','socket','overview','send']){
      const p=await b.newPage(),errors=[],reads=[];
      let writes=0;
      p.setDefaultTimeout(5000);
      const t={id:'2',startedAt:1000,agent:'codex',exited:null,title:'T'};
      await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t]}}));
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/term/send',r=>{writes++;return r.fulfill(changed)});
      if(mode==='read'||mode==='resize')await p.addInitScript(()=>{
        const Native=WebSocket;
        window.WebSocket=class extends Native{
          constructor(url,...args){
            if(url.includes('/ws/term?'))throw Error('blocked');
            return new Native(url,...args);
          }
        };
      });
      await p.route('**/api/term/stream*',r=>{
        const req=r.request(),get=req.method()==='GET';
        const start=get?new URL(req.url()).searchParams.get('expectedStartedAt'):req.postDataJSON().expectedStartedAt;
        reads.push(String(start));
        if(mode==='resize'&&get)return r.fulfill({json:{cursor:'a',data:'ready',reset:true,rows:24,cols:80}});
        return r.fulfill(changed);
      });
      if(mode==='socket')app.ws.on('connection',function close(ws,req){
        if(new URL(req.url,app.url).searchParams.get('start')!=='1000')return;
        app.ws.off('connection',close);
        ws.close(4009,'changed');
      });
      await p.goto(app.url+'/?open=t:2&tab=screen');
      const input=p.locator('#tin');
      await input.waitFor();
      t.startedAt++;
      if(mode==='overview')await p.evaluate(()=>refreshOverview());
      if(mode==='send'){
        await input.fill('test');
        await input.press('Enter');
      }
      const reopen=p.locator('#termConnectionStatus button');
      await reopen.waitFor();
      assert.ok(await p.isDisabled('#tsend'));
      await input.fill('keep');
      await input.press('Enter');
      await p.waitForTimeout(650);
      assert.equal(await input.inputValue(),'keep');
      assert.equal(writes,mode==='send'?1:0);
      assert.deepEqual(reads,mode==='read'?['1000']:mode==='resize'?['1000','1000']:[]);
      if(mode==='socket'||mode==='overview'){
        const opened=p.waitForEvent('websocket',ws=>new URL(ws.url()).searchParams.get('start')==='1001');
        await reopen.click();
        await opened;
        await p.waitForSelector('#tsend:enabled');
      }
      assert.deepEqual(errors,[]);
      await p.close();
      console.log('PASS stale terminal',mode);
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
