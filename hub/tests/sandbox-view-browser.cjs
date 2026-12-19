'use strict';
const fixture=require('./browser-fixture');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch();
  try{
    const p=await browser.newPage({viewport:{width:390,height:690},hasTouch:true});
    p.setDefaultTimeout(4500);
    const frames=[],writes=[],errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const image=await p.screenshot({type:'jpeg',encoding:'base64'});
    await p.route('**/api/sandbox**',r=>{
      if(r.request().method()==='GET')return r.fulfill({json:{
        windows:true,available:true,cliDetected:true,preflight:{},runningWindow:true,hostBusy:true,profiles:[],minMemoryMb:2048,maxMemoryMb:4096,
      }});
      const req=r.request().postDataJSON();
      if(req.action==='frame')frames.push(...req.events);else writes.push(req.action);
      return r.fulfill({json:req.action==='open'?{image,token:'fixture'}:{}});
    });
    await p.goto(app.url+'/?t=fixture');
    await p.waitForFunction(()=>booted);
    await p.evaluate(()=>openSandboxDialog());
    assert(!await p.isVisible('[data-sandbox-action=stop]'));
    await p.click('[data-sandbox-action=desktop]');
    const img=p.locator('.desktop-viewport img');
    await img.waitFor();
    await p.click('[data-mode=pan]');
    await p.click('[data-zoom="1"]');
    assert(await p.locator('.desktop-viewport').evaluate(el=>el.scrollWidth>el.clientWidth));
    await img.click();
    await p.click('[data-mode=input]');
    assert.equal(frames.length,0);
    await p.fill('[data-desktop-controls] input','전송 확인');
    const typed=p.waitForResponse(r=>r.url().endsWith('/desktop')&&r.request().postDataJSON().events?.length>0);
    await p.click('[data-desktop-text]');
    await typed;
    assert.deepEqual(frames,[{type:'text',text:'전송 확인'}]);
    const closing=p.waitForResponse(r=>r.url().endsWith('/desktop')&&r.request().postDataJSON().action==='close');
    await p.getByRole('button',{name:'연결 닫기'}).click();
    await closing;
    assert.deepEqual(writes,['open','close']);
    assert.deepEqual(errors,[]);
    console.log('PASS outside instance, zoom and pan, keyboard, connection only');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
