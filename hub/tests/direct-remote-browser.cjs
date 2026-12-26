'use strict';
const assert=require('node:assert/strict');
const fixture=require('./direct-poll-fixture.cjs');
require('./sidechat-fixture.cjs')(async({p,feed,jobs})=>{
  const {read,job,close}=fixture();
  let lost=false,bodies=0,replies=0,parts=0;
  try{
    await p.route('**/api/transcript?*',async route=>{
      const data=await read(new URL(route.request().url()).searchParams);
      if(data.directCalls)replies++;
      if(data.messages)bodies++;
      if(data.directDelta){
        parts++;
        if(lost){
          data.directDelta.parts[0].offset++;
          lost=false;
        }
      }
      await route.fulfill({json:data});
    });
    await p.reload();
    const body=feed.locator('[data-direct-body]');
    await body.filter({hasText:'시작'}).waitFor();
    await body.evaluate(el=>{
      window.original=el;
      window.renders=0;
      const patch=ChatFeed.patch;
      ChatFeed.patch=(host,...args)=>{
        if(host.id==='chatMsgsHost')renders++;
        return patch(host,...args);
      };
    });
    const advance=async text=>{
      job.reply+=text;
      await feed.evaluate(el=>el._triggerPoll());
    };
    for(let i=0;i<6;i++)await advance(' '+i);
    const draft=p.locator('[data-chat-prompt]:visible').first();
    await draft.fill('초안 유지');
    await feed.evaluate(e=>e.scrollTop-=300);
    await advance(' 입력 중');
    assert.equal(await body.textContent(),job.reply);
    await body.evaluate(el=>getSelection().selectAllChildren(el));
    await advance(' 다음');
    assert.doesNotMatch(await body.textContent(),/다음/);
    await p.evaluate(()=>getSelection().removeAllRanges());
    await body.filter({hasText:'다음'}).waitFor();
    assert.deepEqual(await body.evaluate(el=>[el===original,renders]),[true,0]);
    assert.deepEqual([bodies,replies,parts],[1,1,8]);
    lost=true;
    await advance(' 복구');
    await body.filter({hasText:'복구'}).waitFor();
    assert.equal(await body.textContent(),job.reply);
    assert.deepEqual([bodies,replies],[1,2]);
    job.status='done';
    await advance(' 완료');
    await feed.locator('.msg-direct-a').filter({hasText:'완료'}).waitFor();
    assert.equal(await body.count(),0);
    assert.equal(await draft.inputValue(),'초안 유지');
    assert.equal(jobs.length,0);
    console.log('PASS direct CLI reload, partial responses, selection and missing chunk recovery');
  }finally{close()}
},390).catch(e=>{console.error(e);process.exitCode=1});
