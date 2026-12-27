'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage({viewport:{width:360,height:740}});
    p.setDefaultTimeout(6000);
    p.on('pageerror',e=>{throw e});
    const writes=[],queries=[];
    await p.goto(app.url);
    await p.waitForFunction(()=>booted && state.terms.length);
    const t=await p.evaluate(()=>state.terms.find(t=>t.id==='2'));
    await p.route('**/api/term/send',r=>{
      writes.push(r.request().postDataJSON());
      return r.fulfill({json:{ok:true}});
    });
    let first;
    await p.route('**/api/term/read?*',r=>{
      queries.push(r.request().url());
      return r.fulfill({json:{...t,ok:true,lines:['ready']}});
    });
    await p.route('**/api/term/send-trace?*',r=>{
      queries.push(r.request().url());
      if(!first){first=r;return}
      return r.fulfill({json:{rows:[{at:2,ticket:'fresh',steps:[]}]}});
    });
    await p.evaluate(()=>{
      clientIncident('old','2','old-session',{expectedSessionId:'other'});
      openChatTerminalControls(state.terms.find(t=>t.id==='2'),'2',()=>window.quoted=true);
    });
    const key=p.locator('[data-terminal-key="enter"]');
    await key.click();
    await p.getByText('터미널에 키를 전달했습니다.').waitFor();
    assert.deepEqual(writes,[{id:t.id,expectedStartedAt:t.startedAt,expectedSessionId:t.sessionId,keys:['enter']}]);
    const request=p.waitForRequest('**/api/term/send-trace?*');
    await p.locator('[data-terminal-trace]').click();
    await request;
    await p.locator('[data-terminal-control-refresh]').click();
    const list=p.locator('[data-delivery-steps]');
    await list.getByText(/fresh/).waitFor();
    await first.fulfill({json:{rows:[{at:1,ticket:'stale',steps:[]}]}});
    await p.waitForLoadState('networkidle');
    assert.match(await list.innerText(),/fresh/);
    assert.doesNotMatch(await list.innerText(),/stale|old-session/);
    for(const url of queries){
      const q=new URL(url).searchParams;
      assert.equal(q.get('expectedStartedAt'),String(t.startedAt));
      assert.equal(q.get('expectedSessionId'),t.sessionId);
    }
    await p.route('**/api/overview**',r=>r.fulfill({json:{terms:[{...t,sessionId:'changed'}]}}));
    await p.evaluate(()=>refreshOverview());
    assert.equal(await list.innerText(),'');
    assert.ok(await p.locator('[data-trace-quote]').isDisabled());
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(()=>!!(window.quoted || openChatTerminalControls.revalidate)),false);
    console.log('PASS scoped keys, latest trace and stale quote');
  } finally {await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
