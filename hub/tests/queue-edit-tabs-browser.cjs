'use strict';
const a=require('node:assert/strict');
const conflictTabs=require('./native-conflict-tabs.cjs');
require('./terminal-phase-fixture.cjs')('codex',async({term,open,write,read,meta,info,server,show})=>{
  const root=await open(1280);
  await meta({status:'busy'});
  write('• Working (esc to interrupt)\r\n');
  const scope={expectedStartedAt:term.startedAt,expectedSessionId:term.meta.sessionId};
  const job={...scope,id:term.id,deliveryId:require('node:crypto').randomUUID(),
    text:'초안',submit:true,queueIfBusy:true,afterTurn:true};
  const queued=await root.evaluate(body=>api('/api/term/send',{method:'POST',body,requireOk:true}),job);
  a.ok(queued.queued);
  const list=async()=>{
    const r=await server.api('term/chat-queue?'+new URLSearchParams({term:term.id,...scope}));
    a.equal(r.status,200);
    return (await r.json()).items;
  };
  const [item]=await list();
  a.equal(item.id,queued.queueId);
  const drafts=['첫째 창','둘째 창'],input='[data-hub-prompt-in]';
  const path='/api/term/chat-queue';
  const {pages,errors,conflicts}=await conflictTabs(root,path,2);
  // Let both tabs submit the same revision before either request reaches Rust.
  const ready=Promise.withResolvers(),writes=[];
  await Promise.all(pages.map(async(p,i)=>{
    await show(p,'chat');
    await p.locator('[data-chat-queue]:visible').click();
    await p.locator('[data-queue-action=edit]:visible').click();
    await p.locator(input).fill(drafts[i]);
    await p.route('**'+path,async r=>{
      writes.push(r.request().postDataJSON());
      if(writes.length===2)ready.resolve();
      await ready.promise;
      await r.continue();
    });
  }));
  const statuses=await Promise.all(pages.map(async p=>{
    const reply=p.waitForResponse(r=>r.url().endsWith(path)&&r.request().method()==='POST');
    await p.locator(input).press('Control+Enter');
    return (await reply).status();
  }));
  a.deepEqual([...statuses].sort(),[200,409]);
  const saved=statuses.indexOf(200),lost=statuses.indexOf(409);
  a.equal(writes.length,2);
  for(const w of writes)a.deepEqual([w.action,w.id,w.revision],['edit',item.id,item.revision]);
  const other=pages[lost];
  await other.getByRole('button',{name:'수정안 복사'}).waitFor();
  a.equal(await other.locator(input).inputValue(),drafts[lost]);
  await pages[saved].locator(input).waitFor({state:'detached'});
  a.equal(await other.locator('.chat-queue-text').textContent(),drafts[saved]);
  const current=await list();
  a.equal(current.length,1);
  a.equal(current[0].text,drafts[saved]);
  a.equal(current[0].revision,item.revision+1);
  a.equal((await info()).meta.queuedChat[0].text,drafts[saved]);
  a.equal(read('keys'),'');
  a.deepEqual(errors,[]);
  a.deepEqual(conflicts,[lost]);
  console.log('PASS two tabs, one Rust queue edit, losing draft kept');
}).catch(e=>{console.error(e);process.exitCode=1});
