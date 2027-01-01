'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=require('./browser-fixture');
(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [1280,390,320]){
      const p=await browser.newPage({viewport:{width,height:760},serviceWorkers:'block'});
      p.setDefaultTimeout(4000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
      await p.goto(app.url+'/?open=appearance');
      if(width<600)await p.click('#btnMenu');
      await p.click('#btnSideMore');
      await p.getByText('미니 허브 · 메모',{exact:true}).first().click();
      const f=p.frameLocator('iframe[title="미니 허브"]');
      await f.locator('#title').fill('검토 메모');
      await f.locator('#body').fill('## 제목\n**중요**\n- [ ] 점검\n<img src=x onerror=alert(1)>');
      await f.locator('#view').click();
      await f.locator('#preview input').check();
      assert.equal(await f.locator('#preview img').count(),0);
      assert.equal(await f.locator('#preview b').textContent(),'중요');
      await f.locator('#add').click();
      await f.locator('#list').selectOption({label:'검토 메모'});
      await f.locator('#body').press('Escape');
      await p.waitForSelector('dialog[aria-label="미니 허브 · 메모"]',{state:'detached'});
      await p.reload();
      await p.evaluate(()=>window.openMiniHub());
      assert.match(await f.locator('#body').inputValue(),/\[x\]/);
      for(const tab of ['settings','jobs','notes']){
        await f.locator('#'+tab).click();
        assert.equal(await f.locator('body').evaluate(b=>[b,...b.querySelectorAll('main,section,nav,header')].every(x=>x.scrollWidth<=x.clientWidth+1)),true);
      }
      await f.locator('#task').click();
      assert.equal(await p.locator('#ctT').inputValue(),'검토 메모');
      assert.deepEqual(errors,[]);
      console.log('PASS mini',width);
    }
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
