'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const held=Promise.withResolvers();
  try{
    const p=await b.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(8000);
    const errors=[],limits=[];
    p.on('pageerror',e=>errors.push(e.message));
    data.messages.splice(0,Infinity,...Array.from({length:2550},(_,i)=>({role:i%4?'assistant':'user',text:'기록 '+i})));
    data.messages[0].text+='\n이전 요청의 긴 본문'.repeat(180);
    await p.route('**/api/transcript?*',async r=>{
      const qs=new URL(r.request().url()).searchParams;
      if(qs.has('limit'))limits.push(Number(qs.get('limit')));
      if(qs.get('at')==='1024')await held.promise;
      if(qs.get('limit')==='206')return r.fulfill({status:503,json:{error:'일시적 오류'}});
      await r.fallback();
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const feed=p.locator('.chat-scroll'),field=p.locator('[data-chat-prompt]:visible').first();
    await feed.locator('[data-load-older]').waitFor();
    await field.fill('입력 중인 초안');
    await field.evaluate(e=>window.field=e);
    const jump=i=>feed.evaluate((el,i)=>el._jumpToIndex(i),i);
    assert.equal(await jump(2368),false);
    assert.equal(await feed.locator('[data-gi]').count(),120);
    const read=p.waitForRequest('**/api/transcript?*at=1024*');
    const slow=jump(1024);
    await read;
    for(const i of [12,2544,0,1780]){
      assert.ok(await jump(i));
      held.resolve();
      assert.equal(await slow,false);
      const row=feed.locator('.msg.msg-jump-flash[data-gi="'+i+'"]');
      await row.waitFor();
      assert.ok((await row.textContent()).includes('기록 '+i));
      assert.ok(await row.evaluate(el=>{
        const v=el.closest('.chat-scroll').getBoundingClientRect(),r=el.getBoundingClientRect();
        return Math.abs(r.top-v.top)<2&&(el.dataset.gi==='0'?r.height>v.height:r.bottom<=v.bottom+1);
      }));
      assert.ok(await feed.locator('[data-gi]').count()<=80);
      assert.equal(await feed.evaluate(el=>el._chatTranscriptEnd),2550);
    }
    data.messages.push({role:'assistant',text:'새 답변'});
    data.rev++;
    await feed.locator('.btn-latest').tap();
    await feed.getByText('새 답변',{exact:true}).waitFor();
    await feed.locator('.chat-live-pre').waitFor();
    assert.equal(await p.locator('.chat-bottom-float').count(),1);
    assert.ok(await field.evaluate(el=>el===window.field));
    assert.equal(await field.inputValue(),'입력 중인 초안');
    assert.equal(Math.max(...limits),206);
    assert.deepEqual(errors,[]);
    console.log('bounded jumps, last selection wins, draft and live return preserved');
  }finally{held.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
