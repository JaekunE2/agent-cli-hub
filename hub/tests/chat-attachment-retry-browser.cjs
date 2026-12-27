'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(6500);
    const a='aaaaaaaa-bbbb-cccc-dddd-000000000002',other=a.slice(0,-1)+'1';
    const t={id:'2',startedAt:12,exited:null,sessionId:a,agent:'codex'},sent=[],errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t,{...t,id:'1',sessionId:other}]}}));
    await p.route('**/api/term/send',r=>{
      const d=r.request().postDataJSON();
      sent.push([d.expectedSessionId,d.text]);
      return r.fulfill({json:sent.length===1?{ok:false,error:'fixture',delivery:'not-sent'}:{ok:true}});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const field=p.locator('[data-chat-prompt]:visible').first();
    const parts=p.locator('[data-chat-atts]:visible,[data-chat-quote]:visible');
    const go=async id=>{
      await p.evaluate(id=>select({kind:'term',id},'chat',true),id);
      await field.waitFor();
    };
    await field.fill('first');
    await p.evaluate(()=>{
      const host=document.querySelector('.chat-comp-host');
      host._stageChatDraft('',{path:'D:/demo/A.png',name:'A.png'});
      host._setQuote({text:'reference',index:1});
    });
    await go('1');
    assert.equal(await field.inputValue(),'');
    assert.equal(await parts.count(),0);
    await go('2');
    assert.equal(await field.inputValue(),'first');
    assert.equal(await parts.count(),2);
    await field.press('Enter');
    const retry=p.locator('[data-chat-retry]');
    await retry.waitFor();
    assert.equal(await parts.count(),2);
    await retry.click();
    await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size);
    assert.equal(await parts.count(),0);
    assert.equal(await field.inputValue(),'');
    await field.fill('next');
    await field.press('Enter');
    await p.waitForFunction(()=>!chatOutboxes.size);
    assert.match(sent[0][1],/reference[\s\S]*A\.png first/);
    assert.deepEqual(sent,[sent[0],sent[0],[a,'next']]);
    assert.equal(sent[0][0],a);
    assert.deepEqual(errors,[]);
    console.log('PASS navigation preserves attachments and retry clears only the sent copy');
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
