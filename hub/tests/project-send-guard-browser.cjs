'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const project={id:'a',name:'Test',cwd:'D:/demo',agent:'codex',termIds:[],
    tasks:[{id:'t0',title:'Test',stage:'planned',after:[]}]};
  const app=await require('./browser-fixture')({list:()=>[project],tokenSummary:()=>({}),
    allSubChats:()=>({}),listSubChats:()=>[],vaultRuns:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({isMobile:true,hasTouch:true,viewport:{width:320,height:810}});
    p.setDefaultTimeout(6000);
    await require('./ui-catalog/mock.cjs')(p,app.url,'light');
    let target='agent-a',sent=0,release;
    const writes=[],delay=new Promise(resolve=>{release=resolve});
    await p.route('**/api/projects/task-reply?*',r=>r.fulfill({json:{projectId:'a',taskId:'t0',
      canSend:true,sessionId:target,status:'waiting',agent:'codex'}}));
    await p.route('**/api/projects/task-reply',r=>{sent++;return r.abort()});
    await p.route('**/api/projects/task-chat?*',r=>r.fulfill({json:{requestReceipts:true,
      chats:[{id:'c',title:'existing',messages:[],agent:'codex'}]}}));
    await p.route('**/api/projects/task-chat',async r=>{
      writes.push(r.request().postDataJSON());
      if(writes.length>1)return r.fulfill({json:{chat:{id:'c',agent:'codex'}}});
      await delay;
      await r.fulfill({status:409,json:{error:'테스트 충돌'}});
    });
    await p.evaluate(()=>select({kind:'projects'},null,true));
    await p.locator('[data-task=t0]').first().click();
    const reply=p.locator('[data-card-reply-form] textarea'),next=p.locator('#subChatIn');
    await reply.fill('기존 초안');
    target='agent-b';
    await p.evaluate(()=>window.dispatchEvent(new Event('online')));
    await p.locator('[data-reply-switch]').waitFor();
    await p.keyboard.type('continued');
    await p.keyboard.press('Control+Enter');
    assert.equal(await reply.inputValue(),'기존 초안continued');
    await p.locator('[data-reply-switch]').click();
    assert.equal(await reply.inputValue(),'');
    await next.fill('첫 요청');
    await next.press('Enter');
    await p.locator('#subChatSend:disabled').waitFor();
    await next.fill('다음 초안');
    release();
    await p.locator('[data-sc-failed] summary').click();
    await p.locator('[data-sc-repeat]').click();
    await p.locator('[data-sc-failed]').waitFor({state:'detached'});
    assert.equal(sent,0);
    assert.equal(writes.length,2);
    assert.deepEqual(writes[1],writes[0]);
    assert.equal(writes[1].prompt,'첫 요청');
    assert.equal(await next.inputValue(),'다음 초안');
    console.log('PASS project handover guard and isolated retry');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
