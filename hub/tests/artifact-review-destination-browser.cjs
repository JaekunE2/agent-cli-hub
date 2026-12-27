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
  await p.addInitScript(()=>window.HUB_RELAY_BASE='/h/demo');
  await p.goto(app.url+'/?open=t:2&tab=chat');
  await p.locator('[data-chat-prompt]:visible').first().waitFor();
  const ops=[];
  const url='/h/demo/api/artifact-file?session=s&path=page.html';
  const row=await p.evaluate(url=>{
    const t=state.terms.find(t=>t.id==='2');
    state.terms.unshift({...t,id:'9',startedAt:900});
    if(artifactReviewApi(url.replace('demo','other')))throw Error('other hub');
    if(artifactReviewApi('https://example.test'+url))throw Error('foreign');
    return {id:'a',state:'ready',targetTerm:'2',targetStartedAt:t.startedAt,
      targetSid:t.sessionId,comment:'수정',message:'제목 수정',kind:'html'};
  },url);
  await p.route('**/h/demo/api/artifact-reviews*',r=>{
    const req=r.request(),uri=new URL(req.url());
    if(uri.searchParams.has('version'))return r.fulfill({contentType:'text/html',body:'ok'});
    if(req.method()==='GET')return r.fulfill({json:{items:[row]}});
    const data=req.postDataJSON();
    ops.push(data);
    if(data.operation==='sent'&&ops.length===2)return r.fulfill({status:503,json:{error:'test outage'}});
    return r.fulfill({json:{review:{id:'child'}}});
  });
  await p.evaluate(url=>openArtifactReviews(url,{}),url);
  const retry=p.locator('[data-review-op=retry]');
  await retry.click();
  await p.locator('[data-review-error]').filter({hasText:'세션에 보냈습니다'}).waitFor();
  assert.equal(writes.length,1);
  const [sent]=writes;
  assert.equal(sent.id,'2');
  assert.equal(sent.expectedStartedAt,1000);
  assert.equal(sent.expectedSessionId,row.targetSid);
  assert.match(sent.text,/Review-ID: child/);
  assert.deepEqual(ops.map(x=>x.operation),['create','sent','sent']);
  assert.equal(ops[0].expectedStartedAt,1000);
  await p.evaluate(()=>state.terms.find(t=>t.id==='2').startedAt++);
  await retry.click();
  await p.locator('[data-review-error]').filter({hasText:/세션 상태가 변경/}).waitFor();
  assert.equal(writes.length,1);
  assert.equal(await retry.count(),0);
  await p.locator('dialog [data-review-op=redirect]').waitFor();
  console.log('PASS relay history and same-session terminal selection');
  assert.deepEqual(errors,[]);
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
