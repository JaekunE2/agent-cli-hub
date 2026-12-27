'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const {app}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
  const p=await b.newPage({viewport:{width:390,height:810},isMobile:true,hasTouch:true});
  const errors=[],writes=[];
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/term/send',r=>{
    writes.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true}});
  });
  await p.goto(app.url+'/?open=t:2&tab=chat');
  await p.locator('[data-chat-prompt]:visible').first().waitFor();
  const ops=[];
  await p.route('**/api/artifact-reviews*',async r=>{
    const {operation}=r.request().postDataJSON();
    ops.push(operation);
    if(operation==='create')await p.evaluate(()=>state.terms.find(t=>t.id==='2').startedAt++);
    return r.fulfill({json:{review:{id:'demo'}}});
  });
  await p.route('**/api/artifact-file*',r=>r.fulfill({contentType:'text/html',body:'<h1>test</h1>'}));
  const input=p.locator('[data-chat-prompt]:visible').first();
  await input.fill('초안');
  await p.evaluate(()=>openArtifact('demo',{kind:'html',ext:'html',name:'demo.html',path:'demo.html'}));
  const dialog=p.locator('dialog:modal').last();
  await dialog.locator('[data-av-review]').click();
  await dialog.locator('[data-review-full]').click();
  const field=dialog.locator('.review-controls textarea');
  await field.fill('제목 확인');
  await dialog.locator('.review-controls button.primary').click();
  await dialog.getByText(/세션 상태가 변경/).first().waitFor();
  assert.deepEqual(ops,['create','discard']);
  assert.equal(writes.length,0);
  assert.equal(await input.inputValue(),'초안');
  assert.equal(await field.inputValue(),'제목 확인');
  console.log('PASS stale after snapshot, pending comment and draft kept');
  assert.deepEqual(errors,[]);
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
