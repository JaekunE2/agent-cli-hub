'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const {app,data} = await require('./chat-session-fixture')();
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const file = name => ({name,path:name,kind:'markdown',ext:'md',main:true,size:12000});
    data.items = [file('old.md'),file('current.md')];
    for (const width of [320,390,1320]) {
      const p=await browser.newPage({viewport:{width,height:830}});
      p.setDefaultTimeout(4200);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/artifact-file?**', async r=>{
        const name = new URL(r.request().url()).searchParams.get('path');
        if (name==='old.md') await new Promise(resolve=>setTimeout(resolve,500));
        await r.fulfill({body:(name+' 내용\n\n').repeat(220)});
      });
      await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      await p.waitForSelector('[data-chat-prompt]');
      await p.evaluate(([a,b])=>{
        ACH_PREVIEW.openArtifact(currentSessionId(),a);
        ACH_PREVIEW.openArtifact(currentSessionId(),b);
      },data.items);
      await p.waitForSelector('.pv-doc');
      await p.waitForTimeout(620);
      const pane=p.locator('[data-pv-body]');
      assert.match(await pane.innerText(),/^current\.md/);
      await pane.evaluate(el=>el.scrollTop=708);
      await p.click('[data-pv-mode=source]');
      await p.waitForSelector('[data-pv-body] .pv-code');
      await p.evaluate(()=>window.copyText=s=>window.copied=s);
      await p.click('[data-pv-copy]');
      assert.match(await p.evaluate(()=>window.copied),/^current.md 내용/);
      await p.click('[data-pv-mode=preview]');
      await p.waitForSelector('[data-pv-body] .pv-doc');
      assert.equal(await pane.evaluate(el=>el.scrollTop),708);
      assert.equal(await p.locator('[data-pv-copy-label]').isVisible(),false);
      assert.deepEqual(errors,[]);
      console.log('PASS read and copy source, last selection wins',width);
    }
  } finally { await browser.close();await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
