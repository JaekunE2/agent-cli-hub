'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-store-ui-'));
const key=require('node:crypto').randomUUID();
const server=require('node:http').createServer((q,r)=>{
  r.setHeader('content-type','application/json');
  if(q.url==='/catalog')return r.end('{"items":[{"repo":"demo/project","name":"Test Store"}]}');
  if(q.url==='/api/health')return r.end('{"ok":true}');
  if(q.url==='/api/identity/issue')return r.end('{"identity":{"hubId":"chb-test-ui"}}');
  if(q.url.startsWith('/api/posts?channel='))return r.end('{"posts":[{"id":"test","title":"Test Board"}]}');
  r.writeHead(404);r.end();
});
async function run(){
  server.listen(0,'127.0.0.1');await require('node:events').once(server,'listening');
  const remote='http://127.0.0.1:'+server.address().port;
  require('./native-ui-fixture.cjs')(dir,false);
  fs.writeFileSync(path.join(dir,'.token'),key);
  Object.assign(process.env,{CCD_APP_CATALOG_URL:'',ACH_LANG:'ko',CCD_NATIVE_RELAY:'1',NO_PROXY:'127.0.0.1'});
  const h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  let browser;
  try{
    browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
    const base='http://127.0.0.1:'+h.port;
    if(process.argv.includes('--poll-only')||process.argv.includes('--action-only')){
      const p=await browser.newPage({viewport:{width:1280,height:800},serviceWorkers:'block'});
      p.setDefaultTimeout(8000);
      await p.addInitScript(()=>localStorage.setItem('dots.float','off'));
      await p.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await p.routeWebSocket('**/*',w=>new URL(w.url()).host===new URL(base).host?w.connectToServer():w.close());
      await p.goto(base+'/?open=appearance&t='+key,{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>!!window.viewApps);
      if(process.argv.includes('--action-only'))return await require('./native-action-browser.cjs')(p,dir,h);
      return await require('./native-store-poll-browser.cjs')(p);
    }
    await require('./native-store-settings-browser.cjs')({browser,base,h,key});
    if(process.argv.includes('--settings-only'))return;
    await require('./native-store-browser.cjs')({browser,base,remote,key});
    const config=await (await h.api('chbook/config')).json();
    a.equal(config.displayName,'Test Hub');
    a.equal(config.url,remote);
    const data=await (await h.api('apps-store')).json();
    a.equal(data.entries[0].name,'Test Store');
    console.log('PASS CHBook and app store 1280/390/360, keyboard preview, save and reopen');
  }finally{try{await browser?.close()}finally{await h.stop(true)}}
}
run().catch(e=>{console.error(e.message.split('\n')[0].replaceAll(key,'[private]'),e.stack.split('\n').find(s=>s.includes('.cjs:')));process.exitCode=1}).finally(()=>{
  server.close();fs.rmSync(dir,{recursive:true,force:true})
});
