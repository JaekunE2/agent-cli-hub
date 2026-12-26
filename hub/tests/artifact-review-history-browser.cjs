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
  let rev=0;
  await p.route('**/api/artifact-reviews*',r=>{
    if(new URL(r.request().url()).searchParams.has('version'))return r.fulfill({contentType:'text/html',body:'sample'});
    return r.fulfill({json:{items:Array.from({length:24},(_,i)=>({
      id:String(i),kind:'html',comment:'제목'+i,message:'수정',state:i===1&&rev?'done':'ready',targetTerm:'2',createdAt:1200
    }))}});
  });
  await p.evaluate(()=>openArtifactReviews('/api/artifact-file?session=s&path=test.html',{}));
  const list=p.locator('[data-review-list]'),first=list.locator('#review-0 iframe').first();
  await first.waitFor();
  const initial=await list.locator('iframe').count();
  const live=await first.elementHandle();
  rev++;
  await p.locator('[data-reload-review]').click();
  await list.locator('#review-1 summary').filter({hasText:'완료됨'}).waitFor();
  const retained=await live.evaluate(el=>el.isConnected);
  console.log({initial,retained});
  assert.equal(initial,2);
  assert.ok(retained);
  await list.locator('#review-1 summary').click();
  await list.locator('#review-1 iframe').first().waitFor();
  assert.equal(await list.locator('iframe').count(),4);
  await list.locator('#review-1 summary').click();
  await list.locator('#review-1 iframe').first().waitFor({state:'detached'});
  assert.equal(await list.locator('iframe').count(),2);
  console.log('PASS lazy review snapshots, retained sibling and release');
  assert.deepEqual(errors,[]);
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
