'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
module.exports=({runScheduledChat:run})=>{
  test('scheduled chat rejects expired and missing targets before sending',async()=>{
    const h={structuredChat:{load:()=>null},geminiChat:{load:()=>null}};
    await assert.rejects(run(h,{},'x',Date.now()-1),{code:'TIMEOUT'});
    await assert.rejects(run(h,{},'x',Date.now()+500),{code:'TARGET_MISSING'});
    await assert.rejects(run(h,{cancelRequested:true},'x',Date.now()+500),{code:'REPLACED'});
  });
  test('scheduled chat stops only its own active request',async()=>{
    for(const replaced of [false,true]){
      let done=new Promise(()=>{}),stops=0,subscriptions=0;
      const then=done.then.bind(done);
      done.then=fn=>{subscriptions++;return then(fn)};
      const h={structuredChat:{load:()=>({messages:[]}),send(){},wait:()=>done,stop(){stops++}}};
      const entry={sessionId:'1'};
      const result=run(h,entry,'x',Date.now()+2000,1);
      await new Promise(resolve=>setTimeout(resolve,20));
      if(replaced)done=Promise.resolve();
      entry.cancelRequested=true;
      entry.abort();
      await assert.rejects(result,{code:'REPLACED'});
      assert.equal(entry.abort,null);
      assert.equal(stops,replaced?0:1);
      assert.equal(subscriptions,1);
    }
  });
  test('scheduled Gemini checks revision, reply and deadline even if provider ignores cancellation',async()=>{
    const h={structuredChat:{load:()=>null},geminiChat:{load:()=>({contents:[{}]})}};
    const execute=(ms=500)=>run(h,{sessionId:'2',runId:'demo'},'x',Date.now()+ms);
    h.geminiChat.send=async(c,body,opts)=>{
      assert.equal(opts.origin,'schedule:demo');
      assert.deepEqual(body,{revision:1,text:'x'});
      return {messages:[{role:'assistant',text:'ok'}]};
    };
    assert.equal(await execute(),'ok');
    h.geminiChat.send=async()=>({messages:[{role:'user',text:'x'}]});
    await assert.rejects(execute(),/답변/);
    let signal;
    h.geminiChat.send=(c,b,o)=>{signal=o.signal;return new Promise(()=>{})};
    await assert.rejects(execute(30),{code:'TIMEOUT'});
    assert.equal(signal.aborted,true);
  });
};
