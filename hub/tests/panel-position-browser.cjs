'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const fixture = require('./browser-fixture');

(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [1280,975,390,320]){
      const p=await browser.newPage({viewport:{width,height:800},serviceWorkers:'block',reducedMotion:'reduce'});
      p.setDefaultTimeout(4500);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
      const stable=async (selector,click)=>{
        const boxes=()=>p.locator(selector).evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
        await p.locator('.drw-panel').evaluateAll(els=>Promise.allSettled(
          els.flatMap(el=>el.getAnimations().map(a=>a.finished))));
        const before=await boxes();
        assert.ok(before.length && before.every(r=>r.width>0));
        await p.click(click);
        await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
        assert.deepEqual(await boxes(),before,click);
      };
      await p.goto(app.url+'/?open=appearance');
      await p.waitForSelector('.settings-index');
      const nav='.settings-index button,.settings-find';
      await stable(nav,'[aria-controls="settings-sgDelegation"]');
      await stable(nav+',#sgLocalLlm button','#sgLocalLlm button');
      await p.locator('.settings-content').evaluate(e=>e.scrollTop=e.scrollHeight);
      await stable(nav,'[aria-controls="settings-sgMemory"]');
      await p.route('**/api/shared-library',r=>r.fulfill({json:{local:true,pages:[
        {id:'concepts/demo.md',title:'Example',text:'Text',out:[],back:[]}
      ]}}));
      await p.evaluate(()=>openSharedLibrary({settings:true}));
      await p.waitForSelector('[data-default-agent]');
      await stable('.mw-tabs button','[data-wiki-pages]');
      await stable('.mw-tabs button','[data-wiki-switch]');
      await p.keyboard.press('Escape');
      await p.evaluate(()=>openNewTermDrawer());
      const controls='.nt-launch .drw-head,.shells label,#nOk,.nt-launch .drw-foot [data-drw-close]';
      await stable(controls,'[data-nt-mode=chat]');
      await stable(controls,'[data-nt-mode=term]');
      await stable(controls,'.shells label');
      await p.keyboard.press('Escape');
      assert.deepEqual(errors,[]);
      console.log('PASS stable panel controls',width);
    }
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
