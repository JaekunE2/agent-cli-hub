'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const writes=[];
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
  if(u.pathname!=='/api/term/send')return;
  writes.push(await require('node:stream/consumers').json(req));res.end('{"ok":true}');return true;
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage();
  p.setDefaultTimeout(5000);
  await p.goto(app.url);
  await p.waitForFunction(()=>booted&&state.terms.length===2);
  await p.evaluate(()=>{
   const t=state.terms[0];t.startedAt=500;t.sessionId='s1';
   HUB_OPS.openMultiMonitor();
  });
  await p.click('[data-mm-tab=compare]');
  await p.check('[data-mm-toggle="1"]');
  await p.fill('#mmComparePrompt','same title');
  await p.evaluate(()=>{state.terms[0].sessionId='s2'});
  await p.click('[data-mm-broadcast]');
  assert.equal(await p.inputValue('#mmComparePrompt'),'same title');
  assert.equal(writes.length,0);
  assert.ok(await p.isDisabled('[data-mm-broadcast]'));
  await p.check('[data-mm-toggle="1"]');
  await p.click('[data-mm-broadcast]');
  await p.getByText(/전달 완료/).waitFor();
  assert.equal(writes.length,1);
  assert.equal(writes[0].expectedSessionId,'s2');
  assert.equal(writes[0].expectedStartedAt,500);
  console.log('PASS monitor reselect after conversation changed');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
