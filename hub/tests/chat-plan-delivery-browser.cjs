'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  data.messages.splice(0,Infinity,{role:'user',text:'계획'},{role:'assistant',text:'- [ ] First\n- [ ] Second'});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage(),writes=[],errors=[];
    p.setDefaultTimeout(5500);
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/term/send',r=>{
      writes.push(r.request().postDataJSON());
      return r.fulfill({json:writes.length===1?{ok:false,error:'rejected',delivery:'not-sent'}:{ok:true}});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const input=p.locator('[data-chat-prompt]:visible').first();
    await input.fill('다음 초안');
    const card=p.locator('[data-plan-card]');
    await card.locator('summary').click();
    await card.locator('[data-plan-idx]').first().uncheck();
    const run=card.locator('[data-plan-run]');
    const target=await p.evaluate(()=>{
      window.confirmHubAction=async()=>true;
      const t=state.terms.find(t=>t.id==='2');
      window.__hubActivePipelines=new Map([['a',{id:'a',termId:'2',sessionId:t.sessionId,status:'running'}]]);
      window.dispatchEvent(new Event('hub:pipeline-change'));
      return t.sessionId;
    });
    await run.click();
    await p.locator('[data-pq-id]').waitFor();
    assert.equal(writes.length,0);
    await p.evaluate(()=>{
      window.__hubActivePipelines.clear();
      window.dispatchEvent(new Event('hub:pipeline-change'));
    });
    await p.locator('[data-chat-retry]').click();
    await p.locator('[data-chat-send-error]').waitFor({state:'hidden'});
    assert.equal(writes.length,2);
    for(const d of writes){
      assert.equal(d.id,'2');
      assert.equal(d.expectedStartedAt,1000);
      assert.equal(d.expectedSessionId,target);
      assert.equal(d.clearDraft,false);
      assert.match(d.text,/Second/);
      assert.doesNotMatch(d.text,/First|초안/);
    }
    assert.equal(await input.inputValue(),'다음 초안');
    await p.evaluate(()=>{
      window.confirmHubAction=async()=>{
        state.terms.find(t=>t.id==='2').startedAt++;
        return true;
      };
    });
    await run.evaluate(btn=>btn.onclick());
    assert.equal(writes.length,2);
    assert.deepEqual(errors,[]);
    await p.context().close();
    console.log('plan delivery OK');
    for(const mode of ['auto','cancel','receipt','relock','echo'])
      await require('./chat-plan-retry.cjs')(b,app,data,target,mode);
  } finally { await b.close();await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
