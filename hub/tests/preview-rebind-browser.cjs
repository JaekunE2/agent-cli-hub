'use strict';
const {chromium}=require('playwright'), assert=require('node:assert/strict');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [390,1300]) {
      const p=await b.newPage({viewport:{width,height:810},isMobile:width<600,hasTouch:width<600});
      p.setDefaultTimeout(6000);
      const a='aaaaaaaa-bbbb-cccc-dddd-000000000002',next=a.slice(0,-1)+'1';
      const t={id:'2',startedAt:11111,exited:null,sessionId:a,agent:'codex'};
      const file={name:'note.md',path:'note.md',kind:'markdown',ext:'md',size:60,main:true};
      const calls=[],errors=[];
      let release;
      const held=new Promise(resolve=>release=resolve);
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[t]}}));
      const name=r=>new URL(r.request().url()).searchParams.get('session')===a?'Alpha':'Beta';
      await p.route('**/api/artifacts?*',async r=>{
        calls.push(name(r));
        const late=calls.length===2;
        if(late)await held;
        return r.fulfill({json:{items:[{...file,title:late?'old':name(r)}]}});
      });
      await p.route('**/api/artifact-file?*',r=>r.fulfill({body:name(r)}));
      await p.goto(app.url+'/?open=t:2&tab=chat');
      await p.locator('#chatMsgsHost .msg.user').first().waitFor();
      assert.deepEqual(calls,[]);
      await p.evaluate(()=>ACH_PREVIEW.openPanel('preview'));
      const pane=p.locator('[data-pv-body]');
      await pane.getByText('Alpha',{exact:true}).first().waitFor();
      const requested=p.waitForRequest('**/api/artifacts?*');
      await p.evaluate(()=>{window.oldList=ACH_PREVIEW.getActiveController().refresh(true)});
      await requested;
      t.sessionId=next;
      try {
        await p.evaluate(()=>refreshOverview());
        await pane.getByText('Beta',{exact:true}).first().waitFor();
      } finally {release()}
      await p.evaluate(()=>window.oldList);
      assert.equal((await pane.textContent()).trim(),'Beta');
      assert.match(await p.locator('[data-pv-pick]').textContent(),/^Beta/);
      assert.ok(await p.evaluate(()=>ACH_PREVIEW.getActiveController().activeArtifact(currentSessionId())));
      assert.deepEqual(calls,['Alpha','Alpha','Beta']);
      assert.deepEqual(errors,[]);
    }
    console.log('PASS lazy preview and delayed list after session switch');
  } finally {await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
