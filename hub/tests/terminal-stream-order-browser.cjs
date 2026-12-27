'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const {app}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const mode of ['reject','lost','empty','success','resize','read-flap']){
   const p=await b.newPage({viewport:{width:390,height:804},isMobile:true,hasTouch:true});
   p.setDefaultTimeout(5500);
   const allow=Promise.withResolvers(),wire=[],errors=[];
   let down=false;
   p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(()=>{
    const Native=WebSocket;
    window.WebSocket=class extends Native{
     constructor(url,...args){if(url.includes('/ws/term?'))throw Error('blocked');return new Native(url,...args)}
    };
   });
   await p.route('**/api/term/stream*',async r=>{
    const req=r.request();
    if(req.method()==='GET')return down?r.fulfill({status:503,json:{error:'offline'}}):
     r.fulfill({json:{ok:true,cursor:'x',data:'READY',cols:80,rows:24}});
    const {data}=req.postDataJSON();
    if (data==='a') wire.length=0;
    wire.push(data||'resize');
    if(data==='a'){
     await allow.promise;
     if(mode==='reject')return r.fulfill({status:409,json:{ok:false,error:'rejected'}});
     if(mode==='lost')return r.abort();
     if(mode==='empty')return r.fulfill({json:{}});
    }
    return r.fulfill({json:{ok:true}});
   });
   await p.goto(app.url+'/?open=t:2&tab=screen');
   await p.locator('.xterm-rows').filter({hasText:'READY'}).waitFor();
   await p.focus('.xterm-helper-textarea');
   const sent=p.waitForRequest(r=>r.url().includes('/term/stream')&&r.method()==='POST'&&r.postDataJSON().data==='a');
   await p.keyboard.type('a');
   await sent;
   await p.keyboard.type('bc');
   if(mode==='resize'){await p.setViewportSize({width:450,height:820});await p.waitForTimeout(240)}
   await p.keyboard.press('Enter');
   if(mode==='read-flap'){
    down=true;
    await p.waitForResponse(r=>r.url().includes('/term/stream')&&r.status()===503);
   }
   const note=p.locator('#termConnectionStatus');
   if(mode==='success'){
    await note.filter({hasText:'이전 입력 접수 확인 중'}).waitFor();
    await p.waitForTimeout(360);
    assert.ok(await note.isVisible());
   }
   assert.deepEqual(wire,['a']);
   const rejected=['reject','lost','empty'].includes(mode);
   const done=rejected?null:p.waitForResponse(r=>r.url().includes('/term/stream')&&
    r.request().method()==='POST'&&r.request().postDataJSON().data==='\r');
   allow.resolve();
   if(rejected)await p.waitForTimeout(350);
   else await done;
   if(mode==='success')await note.waitFor({state:'hidden'});
   assert.deepEqual(wire.slice(1),rejected?[]:mode==='resize'?['bc','resize','\r']:['bc','\r'],mode);
   assert.deepEqual(errors,[]);
   await p.close();
   console.log('PASS stream order',mode);
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
