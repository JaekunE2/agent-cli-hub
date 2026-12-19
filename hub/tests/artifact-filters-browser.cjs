'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const items = Array.from({length:100}, (_,i)=>({
    path:`D:/work/file${i}.md`,name:`file${i}.md`,main:i<50,kind:'md',size:500,ext:'md',
    mtime:Date.now(),linkedAt:Date.now()-1e5,source:i%5?'auto':'pinned'
  }));
  const app = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [320,390,1280]) {
      const p = await b.newPage({viewport:{width,height:800}});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(3900);
      await p.goto(app.url+'/#home');
      await p.waitForFunction(()=>booted);
      let added = 0;
      await p.route('**/api/artifacts**', r=>{
        const url=new URL(r.request().url());
        if (url.pathname.endsWith('/add')) added++;
        const body=r.request().postDataJSON();
        return r.fulfill({json:{items,missing:[{name:'lost.md',path:'D:/old/lost.md'}],ok:true,path:body?.path,size:12}});
      });
      await p.route('**/api/code/find?**',r=>r.fulfill({json:{files:['docs/lost.md']}}));
      await p.evaluate(()=>{
        state.sel={kind:'recent',id:'demo'};
        state.recent=[{sessionId:'demo',cwd:'D:/work'}];
        renderArtifacts('demo',viewGen);
      });
      await p.click('[data-art-scope=all]');
      await p.click('#artOptions');
      await p.click('#artPinned');
      const visible = p.locator('.acard:visible');
      assert.equal(await visible.count(),20);
      await p.click('[data-art-select]');
      await p.click('[data-art-all]');
      await p.fill('#artSearch','file10.md');
      assert.equal(await visible.count(),1);
      assert.match(await p.innerText('[data-art-count]'),/20개 · 숨김 19/);
      await p.click('#artGroupBtn');
      await p.click('[data-art-cancel]');
      await p.click('.art-missing summary');
      await p.click('[data-art-find]');
      await p.waitForSelector('#cmdkIn');
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#apOk').count(),1);
      await p.click('#apPick');
      await p.waitForSelector('.cmdk-item');
      await p.keyboard.press('Enter');
      await p.waitForSelector('#apOk:enabled');
      assert.match(await p.inputValue('#apPath'),/docs[/\\]lost.md/);
      assert.equal(added,0);
      await p.click('#apOk');
      await p.waitForSelector('#apOk',{state:'detached'});
      assert.equal(added,1);
      assert.deepEqual(errors,[]);
      console.log('PASS 100 files, filter, pick, cancel, add',width);
    }
  } finally { await b.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
