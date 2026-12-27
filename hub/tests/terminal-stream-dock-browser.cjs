'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const {app}=await require('./chat-session-fixture')(),b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const mode of ['recover','reject','change','fail-dock']){
   const p=await b.newPage();
   const wire=[],errors=[],gate=Promise.withResolvers();
   p.on('pageerror',e=>errors.push(e.message));
   p.setDefaultTimeout(5000);
   await p.addInitScript(()=>{
    const Native=WebSocket;
    window.WebSocket=class extends Native{
     constructor(url,...args){if(url.includes('/ws/term?'))throw Error('blocked');return new Native(url,...args)}
    };
   });
   const t={id:'2',agent:'codex',startedAt:1000,exited:null};
   await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t],features:{streamReceipts:true}}}));
   await p.route('**/api/term/send',r=>{
    wire.push(r.request().postDataJSON().text);
    return r.fulfill({json:{ok:mode!=='fail-dock'}});
   });
   await p.route('**/api/term/stream*',async r=>{
    const req=r.request();
    const inputId=new URL(req.url()).searchParams.get('inputId');
    if(inputId)return mode==='change'?r.fulfill({status:409,json:{code:'TERMINAL_CHANGED',error:'changed'}}):
      r.fulfill({json:{ok:true,inputId}});
    if(req.method()==='GET')return r.fulfill({json:{ok:true,cursor:'x',data:'READY',cols:80,rows:24}});
    const body=req.postDataJSON();
    if(body.data)wire.push(body.data);
    if(body.data==='a'){
     await gate.promise;
     return r.fulfill({status:mode==='reject'?409:503,json:{error:'lost'}});
    }
    return r.fulfill({json:{ok:true,inputId:body.inputId}});
   });
   await p.goto(app.url+'/?open=t:2&tab=screen');
   await p.locator('.xterm-rows').filter({hasText:'READY'}).waitFor();
   const raw=p.locator('.xterm-helper-textarea'),dock=p.locator('#tin');
   await raw.press('a');
   await dock.fill('draft');
   await dock.press('Enter');
   await raw.press('Enter');
   await p.waitForTimeout(100);
   assert.deepEqual(wire,['a']);
   gate.resolve();
   if(mode==='change')await p.locator('#termConnectionStatus button').waitFor();
   else await p.locator('#tsend:enabled').waitFor();
   await p.waitForTimeout(180);
   assert.deepEqual(wire,mode==='recover'?['a','draft','\r']:mode==='fail-dock'?['a','draft']:['a'],mode);
   assert.equal(await dock.inputValue(),mode==='recover'?'':'draft');
   assert.deepEqual(errors,[]);
   await p.close();
   console.log('PASS stream dock',mode);
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
