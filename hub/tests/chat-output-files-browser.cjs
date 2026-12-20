'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    data.items=['html','png','md','zip','customformat'].map((ext,i)=>({
      path:'C:/Downloads/DFC Preview.'+ext, name:'DFC Preview.'+ext, size:24, ext,
      kind:['html','image','markdown','file','file'][i]
    }));
    data.messages.splice(1,Infinity,{role:'assistant',text:data.items.map(it=>
      '[화면 시안 열기]('+encodeURI(it.path)+')').join('\n')});
    for(const width of [320,1200]){
      const p=await b.newPage({viewport:{width,height:750}});
      p.setDefaultTimeout(4000);
      await p.route('**/api/artifact-file?*',route=>route.fulfill({
        contentType:'text/html',body:'<b>DFC preview</b>'}));
      await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      const cards=p.locator('.chat-result-card');
      await cards.nth(4).waitFor();
      assert.equal(await cards.count(),5);
      await p.frameLocator('.chat-result-html').getByText('DFC preview').waitFor();
      assert.equal(await p.locator('.chat-result-html').getAttribute('sandbox'),'');
      for(const [i,it] of data.items.entries()){
        const a=cards.nth(i).locator('[download]');
        assert.equal(await a.getAttribute('download'),it.name);
        assert.match(await a.getAttribute('href'),/&dl=1$/);
        const r=await a.boundingBox();
        assert(r.x>=0 && r.x+r.width<=width,JSON.stringify(r));
      }
      await cards.nth(2).locator('summary').click();
      await cards.nth(2).locator('pre').waitFor();
      const [dl]=await Promise.all([p.waitForEvent('download'),cards.nth(3).locator('[download]').click()]);
      assert.equal(dl.suggestedFilename(),'DFC Preview.zip');
      console.log('PASS',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
