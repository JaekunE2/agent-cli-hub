'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const term={id:'2',agent:'codex',title:'Test',status:'idle',exited:null,startedAt:12345,sessionId:'session-a'};
  const writes=[], errors=[], snapshots=[];
  const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return true};
    if(u.pathname==='/api/overview')return json({terms:snapshots.shift() || [term],features:{deliveryReceipts:true}});
    if(u.pathname==='/api/term/send'){
      let body=''; for await(const chunk of req)body+=chunk;
      writes.push(JSON.parse(body));
      return json({ok:true});
    }
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(7000);
    p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
    await p.goto(f.url+'/?open=t:2&tab=chat');
    const input=p.locator('[data-chat-prompt]:visible').first();
    const send=async text=>{
      await input.fill(text);
      await input.press('Enter');
      await p.waitForFunction(()=>chatOutboxes.size>0);
      await p.waitForFunction(el=>!el.value,await input.elementHandle());
      assert.equal(await input.inputValue(),'');
    };
    const offline=v=>p.context().setOffline(v);
    await input.waitFor();
    await offline(true);
    await send('one');
    await p.locator('.msg-pending').getByText('연결 후 자동 전송').first().waitFor();
    await send('two');
    await p.locator('[data-chat-tools]').first().click();
    await p.getByRole('menuitem',{name:/연결 후 자동 전송 · 2/}).click();
    await p.getByRole('menuitem',{name:/two/}).waitFor();
    await p.keyboard.press('Escape');
    const ids=await p.evaluate(()=>JSON.parse(sessionStorage['ach-outbox-v1:']).map(x=>x.deliveryId));
    assert.equal(writes.length,0);
    snapshots.push([], [{...term,restoring:true}]);
    await offline(false);
    await p.waitForFunction(()=>!chatOutboxes.size);
    assert.deepEqual(writes.map(x=>x.text),['one','two']);
    assert.deepEqual(writes.map(x=>x.deliveryId),ids);
    assert.ok(writes.every(x=>x.id==='2'&&x.expectedStartedAt===12345));
    await offline(true);
    await send('restore');
    await p.locator('.msg-pending').getByText('연결 후 자동 전송').first().waitFor();
    await p.goto('about:blank');
    await offline(false);
    // Boot can finish before IndexedDB has restored the outbox.
    const [restored]=await Promise.all([
      p.waitForResponse('**/api/term/send'),p.goto(f.url+'/?open=t:2&tab=chat')
    ]);
    await input.waitFor();
    await restored.finished();
    await p.waitForFunction(()=>booted&&!chatOutboxes.size);
    assert.deepEqual(writes.map(x=>x.text),['one','two','restore']);
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('ach-outbox-v1:')),null);
    await offline(true);
    assert.ok(writes.every(x=>x.expectedSessionId==='session-a'));
    await send('session changed');
    term.sessionId='session-b';
    await offline(false);
    const failure=p.locator('[data-chat-send-note]').getByText(/자동 전송을 보류/);
    await failure.waitFor();
    assert.equal(writes.length,3);
    assert.equal(await input.inputValue(),'');
    await p.locator('[data-chat-dismiss]').click();
    await failure.waitFor({state:'hidden'});
    await offline(true);
    await send('held');
    term.startedAt++;
    await offline(false);
    await p.locator('[data-chat-send-note]').getByText(/자동 전송을 보류/).waitFor();
    assert.equal(writes.length,3);
    assert.deepEqual(errors,[]);
    console.log('PASS mobile ordered offline delivery and stale terminal guard');
  } finally{await b.close();await f.close()}
})();
