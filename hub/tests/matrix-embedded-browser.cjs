'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const {app}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage();
  p.setDefaultTimeout(5000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(app.url+'/?open=t:2&tab=chat');
  await p.locator('.chat[data-painted]').waitFor();
  await p.evaluate(async()=>{
   applyTheme('matrix');
   const frame=document.createElement('iframe');
   frame.id='demo-frame';
   frame.srcdoc='<body><div class="chat-box">embedded</div></body>';
   const wait=new Promise(resolve=>frame.onload=resolve);
   const node=document.createElement('div');
   node.id='demo-probe';
   node.className='chat-box';
   document.body.append(node,frame);
   await wait;
   syncOneFrameVisuals(frame);
  });
  const child=p.frameLocator('#demo-frame').locator('.chat-box');
  await child.waitFor();
  await p.waitForFunction(()=>document.getElementById('demo-frame').contentDocument.getElementById('hubSelectTheme')?.sheet);
  const tone=el=>getComputedStyle(el).backgroundColor;
  const ink=await child.evaluate(tone);
  assert.notEqual(ink,'rgba(0, 0, 0, 0)');
  assert.notEqual(await p.locator('#demo-probe').evaluate(tone),ink);
  assert.ok(await p.evaluate(()=>document.body.hasAttribute('data-hub-shell')));
  await p.evaluate(()=>{
   applyTheme('light');
   syncOneFrameVisuals(document.getElementById('demo-frame'));
  });
  await p.waitForFunction(()=>!document.getElementById('demo-frame').contentDocument.documentElement.hasAttribute('data-hub-matrix'));
  assert.notEqual(await child.evaluate(tone),ink);
  assert.deepEqual(errors,[]);
  console.log('PASS Matrix controls are scoped to embedded apps');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
