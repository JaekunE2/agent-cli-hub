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
    data.items.push({name:'app.js',path:'C:/repo/app.js',kind:'file',linked:true,main:false,ext:'js'});
    data.messages[1].text+='\n[수정한 코드](C:/repo/app.js)';
    for(const width of [320,1200]){
      const p=await b.newPage({viewport:{width,height:750}});
      p.setDefaultTimeout(4000);
      await p.route('**/api/artifact-file?*',route=>route.fulfill({
        contentType:'text/html',body:'<b>DFC preview</b>'}));
      await p.addInitScript(()=>{window.HUB_FILE_HOST=!!sessionStorage.getItem('host-test')});
      await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      const cards=p.locator('.chat-result-card');
      await cards.nth(4).waitFor();
      assert.equal(await cards.count(),5);
      assert.equal(await p.locator('.chat-result-html').count(),0);
      await cards.first().locator('summary').press('Enter');
      await p.frameLocator('.chat-result-html').getByText('DFC preview').waitFor();
      assert.equal(await p.locator('.chat-result-html').getAttribute('sandbox'),'');
      for(const [i,it] of data.items.slice(0,5).entries()){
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
      assert.equal(await cards.locator('.chat-result-open').count(),0);
      const calls=[];
      for(const route of ['artifacts/open-native','fs/open-dir'])await p.route('**/api/'+route,r=>{
        calls.push([route,r.request().postDataJSON().path]);
        return r.fulfill({json:{ok:true}});
      });
      await p.evaluate(()=>sessionStorage.setItem('host-test','1'));
      await p.reload();
      await cards.nth(4).locator('.chat-result-open').waitFor();
      assert.equal(await cards.locator('[download]').count(),0);
      for(const [i,selector,route] of [[0,'.chat-result-open','artifacts/open-native'],
        [0,'[data-result-folder]','fs/open-dir'],[4,'.chat-result-open','fs/open-dir']]){
        if(selector==='[data-result-folder]'&&!await cards.nth(i).evaluate(el=>el.open))
          await cards.nth(i).locator('summary').press('Enter');
        await Promise.all([p.waitForResponse('**/api/'+route),cards.nth(i).locator(selector).click()]);
        assert.deepEqual(calls.at(-1),[route,data.items[i].path]);
      }
      await cards.nth(4).locator('summary').click();
      await cards.nth(4).locator('.chat-result-expand').click();
      const dialog=p.locator('dialog.artifact-preview');
      await dialog.locator('.av-primary #avOpenDir').waitFor();
      await dialog.locator('[data-av-more]').click();
      await dialog.locator('[data-av-copy]').waitFor();
      await p.keyboard.press('Escape');
      await dialog.locator('#avOpenDir').waitFor();
      assert.equal(await dialog.locator('[download],#avOpenNative,#avExtra a[target="_blank"]').count(),0);
      await dialog.locator('#avBody').evaluate(h=>{
        h.innerHTML='<iframe data-office data-unsaved></iframe>';
      });
      await dialog.locator('#avClose').click();
      await p.click('.hub-confirm [value=cancel]');
      await p.keyboard.press('Escape');
      await p.click('.hub-confirm [value=cancel]');
      await dialog.locator('iframe').waitFor();
      await dialog.locator('iframe').evaluate(f=>delete f.dataset.unsaved);
      await dialog.locator('#avClose').click();
      await dialog.waitFor({state:'detached'});
      console.log('PASS',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
