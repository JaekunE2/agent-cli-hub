'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
module.exports=async function checkSubagentViewer(run,width=320){
 const {app}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width,height:720},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(5000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(app.url+'/?open=t:2&tab=chat');
  await p.locator('[data-chat-prompt]:visible').first().waitFor();
  await run(p);
  assert.deepEqual(errors,[]);
 }finally{await b.close();await app.close()}
};
