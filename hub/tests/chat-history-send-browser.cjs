'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const held=Promise.withResolvers();
  try{
    const p=await b.newPage({viewport:{width:1280,height:800}});
    p.setDefaultTimeout(8000);
    const writes=[],errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const rows=Array.from({length:500},(_,i)=>({role:i%4?'assistant':'user',text:'메시지 '+i}));
    data.messages.splice(0,Infinity,...rows);
    await p.route('**/api/term/send',r=>{
      writes.push(r.request().postDataJSON().id);
      const n=writes.length;
      data.messages.push({role:'user',text:'요청 '+n,ts:new Date().toISOString()},{role:'assistant',text:'답변 '+n});
      data.rev++;
      return r.fulfill({json:{ok:true}});
    });
    await p.route('**/api/transcript?*at=112*',async r=>{await held.promise;await r.fallback()});
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const field=p.locator('[data-chat-prompt]:visible').first();
    const feed=p.locator('.chat-scroll');
    await feed.locator('[data-load-older]').waitFor();
    const jump=i=>feed.evaluate((el,i)=>el._jumpToIndex(i),i);
    const send=async n=>{
      await field.fill('요청 '+n);
      const sent=p.waitForRequest('**/api/term/send');
      await field.press('Enter');
      await sent;
      await feed.evaluate(e=>e._notifyOutput());
      await feed.getByText('답변 '+n,{exact:true}).waitFor();
      assert.equal(await feed.getByText('요청 '+n,{exact:true}).count(),1);
      assert.equal(await feed.locator('.btn-latest').count(),0);
    };
    const landed=async()=>{
      const row=feed.locator('.msg.msg-jump-flash[data-gi="12"]');
      await row.getByText('메시지 12',{exact:true}).waitFor();
      assert.ok(await row.evaluate(e=>Math.abs(e.getBoundingClientRect().top-e.closest('.chat-scroll').getBoundingClientRect().top)<2));
    };
    await jump(12);
    await landed();
    assert.equal(await feed.evaluate(e=>e._chatTranscriptEnd),500);
    await send(1);
    const read=p.waitForRequest('**/api/transcript?*at=112*');
    const slow=jump(112);
    await read;
    await send(2);
    held.resolve();
    assert.equal(await slow,false);
    await p.evaluate(()=>select({kind:'recent',id:state.terms.find(t=>t.id==='2').sessionId,at:12},'chat'));
    await landed();
    await send(3);
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('ach-last-sel')).sel.at),-1);
    await p.evaluate(()=>select(state.sel,'chat'));
    await feed.getByText('답변 3',{exact:true}).waitFor();
    assert.deepEqual(writes,['2','2','2']);
    assert.equal(await p.locator('.chat-bottom-float').count(),1);
    assert.deepEqual(errors,[]);
    console.log('sending from a history window or during a jump resumes live chat once');
  }finally{held.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
