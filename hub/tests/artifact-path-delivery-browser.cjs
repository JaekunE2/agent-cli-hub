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
  const input=p.locator('[data-chat-prompt]:visible').first();
  await input.fill('작성 중 초안');
  const file='D:/demo/분석 2026.txt';
  const open=msg=>p.evaluate(([path,message])=>sendPathDialog(path,{message}),[file,msg]);
  await open('확인');
  const button=p.locator('#spOk');
  assert.equal(await p.locator('#spT').inputValue(),'2');
  await p.evaluate(()=>state.terms.find(t=>t.id==='2').sessionId='other');
  await button.click();
  await p.locator('#spStatus').getByText(/세션 상태가 변경/).waitFor();
  assert.equal(writes.length,0);
  assert.equal(await p.locator('#spM').inputValue(),'확인');
  await p.locator('#spT').selectOption('1',{force:true});
  await p.locator('#spM').fill('');
  await button.click();
  await button.waitFor({state:'detached'});
  assert.equal(writes[0].submit,false);
  assert.equal(writes[0].id,'1');
  assert.match(writes[0].text,/분석 2026\.txt/);
  const expected=await p.evaluate(()=>{
    Object.assign(state.features,{deliveryReceipts:true,deliveryLookup:true});
    return state.terms.find(t=>t.id==='2').sessionId;
  });
  const receipts=[];
  await p.route('**/api/term/delivery',r=>{
    receipts.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true,replayed:true}});
  });
  await p.route('**/api/term/send',r=>{
    writes.push(r.request().postDataJSON());
    return r.fulfill({status:503,json:{}});
  });
  await open('검토');
  await button.evaluate(btn=>{btn.click();btn.click()});
  await button.waitFor({state:'detached'});
  assert.equal(writes.length,2);
  assert.deepEqual(receipts,[writes[1]]);
  assert.ok(writes[1].deliveryId);
  assert.equal(writes[1].expectedSessionId,expected);
  assert.equal(writes[1].expectedStartedAt,1000);
  assert.equal(writes[1].clearDraft,false);
  assert.equal(await input.inputValue(),'작성 중 초안');
  console.log('PASS file destination, path only, draft and single receipt');
  assert.deepEqual(errors,[]);
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
