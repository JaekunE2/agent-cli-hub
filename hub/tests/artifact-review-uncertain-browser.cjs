'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage({viewport:{width:390,height:810},isMobile:true,hasTouch:true});
    const errors=[],ops=[];
    let writes=0;
    p.setDefaultTimeout(4500);
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/term/send',r=>{
      writes++;
      return r.fulfill({json:{ok:false,error:'unknown',delivery:'unconfirmed'}});
    });
    const row={id:'parent',state:'ready',comment:'색 수정',message:'색 수정',kind:'html',targetTerm:'2',targetStartedAt:1000};
    const items=[row];
    await p.route('**/api/artifact-reviews*',r=>{
      const req=r.request();
      if(new URL(req.url()).searchParams.has('version'))return r.fulfill({contentType:'text/html',body:'hello'});
      if(req.method()==='GET')return r.fulfill({json:{items}});
      const {operation}=req.postDataJSON();
      ops.push(operation);
      if(operation==='uncertain')items.push({...row,id:'child',parentId:row.id,state:'uncertain'});
      return r.fulfill({json:{review:{id:'child'}}});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await p.locator('[data-chat-prompt]:visible').first().waitFor();
    const show=()=>p.evaluate(()=>openArtifactReviews('/api/artifact-file?session=a&path=file.html',{}));
    const retry=p.locator('#review-parent [data-review-op=retry]');
    await show();
    await retry.click();
    await p.locator('[data-review-error]').filter({hasText:'unknown'}).waitFor();
    for(let i=0;i<2;i++){
      if(i){
        await p.locator('[data-close-review]').click();
        await show();
      }
      await retry.click();
      await p.locator('dialog.hub-confirm [value=cancel]').click();
      await p.locator('dialog.hub-confirm').waitFor({state:'detached'});
      assert.equal(writes,1);
      assert.deepEqual(ops,['create','uncertain']);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS no replay on uncertain delivery, including reopened review');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
