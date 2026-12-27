'use strict';
const fixture=require('./browser-fixture');
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({viewport:{width:320,height:680}});
    page.setDefaultTimeout(5000);
    let sends=0, uploads=0;
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.url().includes('/api/term/send'))sends++;});
    await page.route('**/api/upload?*',r=>r.fulfill(++uploads===2?
      {status:503,json:{error:'다시 연결'}}:{json:{path:`uploads/file${uploads}.txt`}}));
    await page.goto(app.url+'/?t=fixture');
    await page.waitForFunction(()=>booted&&state.terms.length);
    await page.addScriptTag({path:require.resolve('../plugins/mobile-web/ui.js')});
    await page.evaluate(async()=>{
      const cache=await caches.open('hub-share');
      const meta={text:'메모',url:'https://example.invalid',files:[]};
      for(const i of [1,2]){
        const key='/__share/'+i;
        await cache.put(key,new Response('1'));
        meta.files.push({name:'memo.txt',size:1,key});
      }
      await cache.put('/__share/meta',new Response(JSON.stringify(meta)));
      await openShareDrawer();
    });
    await page.click('[data-sh=upload]');
    await page.click('[data-retry="1"]');
    await page.getByText(/저장 완료 2/).waitFor();
    assert.equal(uploads,3);
    await page.keyboard.press('Escape');
    await page.evaluate(()=>openShareDrawer());
    assert(await page.isDisabled('[data-sh=upload]'));
    await page.selectOption('[data-sh-target]','1');
    await page.click('[data-sh=draft]');
    await page.waitForFunction(()=>document.querySelector('#view [data-chat-prompt]')?.value.includes('uploads/file3'));
    assert.equal(await page.evaluate(()=>state.sel.id),'2');
    assert.match(await page.inputValue('#view [data-chat-prompt]'),/메모\nhttps:\/\/example.invalid\nuploads\/file1.txt\nuploads\/file3.txt$/);
    assert.equal(sends,0);
    assert.deepEqual(errors,[]);
    console.log('PASS mixed files with identical names, retry only failed upload, draft only');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
