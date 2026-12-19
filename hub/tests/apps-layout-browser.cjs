'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');
(async()=>{
  const app = {id:'demo',name:'앱 이름',cwd:'D:\\abc',actions:[],type:'report'};
  const writes=[];
  const hub = await fixture({list:()=>[],hidden:()=>new Set()},async (url,req,res)=>{
    if (!url.pathname.startsWith('/api/apps')) return false;
    const p=url.pathname;
    let value={apps:[app]};
    if (p.endsWith('/inspect')) value={manifest:{...app,version:'1.2'}};
    else if (p.endsWith('/files')) value={views:[],data:[{name:'보고서'.repeat(24)+'.json',size:120,mtimeMs:1}]};
    else if (p.endsWith('/data')) value={data:{}};
    else if (req.method!=='GET') {
      let text='';
      for await (const chunk of req) text+=chunk;
      writes.push([p,JSON.parse(text)]);
      value={app};
    }
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(value));
    return true;
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [320,360,390,1200]){
      const page=await browser.newPage({viewport:{width,height:560}});
      page.setDefaultTimeout(4500);
      await page.goto(hub.url);
      await page.evaluate(()=>viewApps());
      await page.click('#btnNewApp');
      await page.fill('#appForm [name=id]','demo');
      await page.fill('#appForm [name=name]','초안');
      await page.click('[data-app-mode=import]');
      await page.fill('#impDir',app.cwd);
      await page.click('#btnImportDir');
      await page.locator('[data-import-result] .warn').waitFor();
      await page.click('[data-app-mode=manual]');
      assert.equal(await page.inputValue('[name=name]'),'초안');
      await page.selectOption('#appForm [name=type]','command');
      await page.fill('[name=cwd]',app.cwd);
      assert.ok(await page.locator('.app-modal .box').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await page.click('.app-save-actions [type=submit]');
      await page.click('[data-apptab=data]');
      await page.click('.data-chat',{trial:true});
      await page.click('.data-del');
      await page.click('.hub-confirm [autofocus]');
      assert.equal(writes.at(-1)[1].name,'초안');
      await page.close();
      console.log('PASS app draft, import preview, save and data actions',width);
    }
    assert.equal(writes.length,4);
  } finally {await browser.close();await hub.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
