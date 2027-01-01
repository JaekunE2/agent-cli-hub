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
    if (req.method==='GET' && p==='/api/apps/'+app.id) value={app};
    else if (p.endsWith('/inspect')) value={manifest:{...app,version:'1.2'}};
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
    const remote=await browser.newPage();
    await remote.addInitScript(()=>{
      window.HUB_RELAY_BASE='/h/test-device/';
      window.HUB_RELAY=true;
      window.QUICK_TUNNEL=true;
      window.LOCAL_TOKEN='relay-session';
    });
    await remote.route('**/h/test-device/**',route=>route.fulfill({contentType:'text/html',body:'app'}));
    await remote.goto(hub.url);
    for(const [kind,id] of [['notebook','gemini-notebook'],['ai-relay','ai-relay']]){
      await remote.evaluate(kind=>{state.webApps=true;select({kind})},kind);
      assert.equal(await remote.locator('#view iframe').evaluate(frame=>new URL(frame.src).pathname),'/h/test-device/app-'+id+'/relay-session/');
    }
    assert.equal(await remote.evaluate(()=>hubAuthUrl('/api/dots/app')),'/h/test-device/api/dots/app');
    assert.equal(await remote.evaluate(()=>appStoreHelpers.proxiedAppUrl({id:'demo',entryUrl:'http://localhost:4321/'})),
      '/h/test-device/app-demo/relay-session/');
    const urls=await remote.evaluate(()=>[
      hubAppFrameUrl({id:'future-tool',viewUrl:'http://localhost:4567/ui/start?q=1#page'}),
      hubAppFrameUrl({id:'hosted',storeSource:{},entryUrl:'https://external.invalid/app'}),
      hubAppFrameUrl({id:'report',entryUrl:'/api/apps/report/view/home.html'})
    ]);
    assert.deepEqual(urls,[
      '/h/test-device/app-future-tool/relay-session/ui/start?q=1#page',
      'https://external.invalid/app',
      '/h/test-device/api/apps/report/view/home.html'
    ]);
    console.log('PASS relay app frames and report URLs');
  } finally {await browser.close();await hub.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
