'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createSessionRoutes}=require('../routes-sessions');
(async()=>{
  const term={id:'51',exited:null,startedAt:42,meta:{queuedChat:[{id:'q',text:'초안',expectedSessionId:'one'}]}};
  const writes=[];
  const routes=createSessionRoutes({
    terms:new Map([[term.id,term]]),termSessionId:()=>'one',agentOf:()=>'codex',isCodexTerm:()=>true,
    readTerm:()=>['› Ask Codex to do anything'],
    ptyPost:async(id,path)=>{writes.push([id,path]);return {ok:true}}
  });
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(url.pathname!=='/api/term/chat-queue')return;
    const body=async()=>{let s='';for await(const c of req)s+=c;return JSON.parse(s)};
    const send=(r,status,data)=>r.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(data));
    return routes.handleSessionRoutes(url.pathname,url,req,res,body,send,()=>true);
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const ctx=await b.newContext();
    const drafts=['첫째 창','둘째 창'];
    const pages=await Promise.all(drafts.map(async text=>{
      const p=await ctx.newPage();
      p.setDefaultTimeout(8000);
      await p.goto(app.url);
      await p.waitForFunction(()=>booted);
      await p.evaluate(()=>{
        const el=document.body.appendChild(document.createElement('div'));
        el.style='position:fixed;inset:0;z-index:10000';
        const sync=mountChatQueue(el,{_liveChatHints:[]});
        sync({id:'51',sessionId:'one',startedAt:42,queuedChatCount:1,queuedChatState:'queued'});
        el.openQueue();
      });
      await p.locator('[data-queue-action=edit]').click();
      await p.locator('[data-hub-prompt-in]').fill(text);
      return p;
    }));
    const codes=await Promise.all(pages.map(async p=>{
      const reply=p.waitForResponse(r=>r.url().endsWith('/chat-queue')&&r.request().method()==='POST');
      await p.locator('[data-hub-prompt-in]').press('Control+Enter');
      return (await reply).status();
    }));
    const lost=codes.indexOf(409),saved=codes.indexOf(200);
    assert.ok(lost>=0&&saved>=0);
    const other=pages[lost];
    await other.getByRole('button',{name:'수정안 복사'}).waitFor();
    assert.equal(await other.locator('[data-hub-prompt-in]').inputValue(),drafts[lost]);
    await pages[saved].locator('[data-hub-prompt-in]').waitFor({state:'detached'});
    assert.equal(await other.locator('.chat-queue-text').textContent(),drafts[saved]);
    assert.equal(term.meta.queuedChat[0].text,drafts[saved]);
    assert.deepEqual(writes,[['51','/meta']]);
    console.log('PASS two tabs, one queue edit, losing draft kept');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
