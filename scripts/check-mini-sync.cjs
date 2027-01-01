'use strict';
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict');
const {chromium}=require('../hub/node_modules/playwright');
const assets=require('./native-check-assets.cjs')();
const start=require('./native-server-fixture.cjs');
(async()=>{
  const root=fs.mkdtempSync(p.resolve('dist/test-mini-'));
  const key=require('node:crypto').randomUUID();
  let server,browser;
  try{
    assets.ui(root,false);
    for(const [dir,exe] of [['local','hub-server.exe'],['release','ptyhost.exe']])
      fs.copyFileSync('dist/native-target/'+dir+'/'+exe,p.join(root,exe));
    assets.bin=root;
    fs.writeFileSync(p.join(root,'.token'),key);
    process.env.CCD_NATIVE_RELAY='0';
    server=await start(root,key,null,null,'side');
    const base='http://127.0.0.1:'+server.port;
    browser=await chromium.launch({args:['--disable-gpu']});
    const errors=[];
    async function open(width){
      const page=await browser.newPage({viewport:{width,height:760},serviceWorkers:'block'});
      page.on('pageerror',e=>errors.push(e.name));
      page.on('dialog',d=>d.accept());
      page.setDefaultTimeout(16000);
      const auth=await page.request.get(base+'/api/auth/cookie',{headers:{'x-token':key}});
      a.equal(auth.status(),200);
      await page.goto(base+'/');
      await page.waitForFunction(()=>!!window.openMiniHub);
      await page.evaluate(()=>window.openMiniHub());
      const f=page.frameLocator('iframe[title="미니 허브"]');
      await f.locator('#settings').waitFor();
      return f;
    }
    const left=await open(1280),right=await open(390);
    await left.locator('#title').fill('private-fixture');
    await left.locator('#settings').click();
    await left.locator('#share').click();
    const code=await left.locator('#code').inputValue();
    a.equal(code.length,64);
    await left.locator('#sync').filter({hasText:'동기화됨'}).waitFor();
    const data=p.join(root,'data');
    const files=fs.readdirSync(data).filter(f=>/^mini-/.test(f));
    a.equal(files.length,1);
    const raw=fs.readFileSync(p.join(data,files[0]),'utf8');
    a(!raw.includes(code)&&!raw.includes('private-fixture'));
    await right.locator('#settings').click();
    await right.locator('#join').click();
    await right.locator('#code').fill(code);
    await right.locator('#join').click();
    await right.locator('#title').waitFor();
    a.equal(await right.locator('#title').inputValue(),'private-fixture');
    await right.locator('#body').fill('mobile edit');
    await left.locator('#notes').click();
    await left.locator('#body').evaluate(async el=>{
      for(let i=0;i<40&&el.value!=='mobile edit';i++)await new Promise(r=>setTimeout(r,500));
    });
    a.equal(await left.locator('#body').inputValue(),'mobile edit');
    a.deepEqual(errors,[]);
    console.log('PASS isolated Rust Hub, desktop/mobile sync, encrypted storage');
  }finally{
    await browser?.close();
    await server?.stop(true);
    fs.rmSync(root,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e.name,e.message.slice(0,180),e.stack.split('\n').find(x=>x.includes('check-mini-sync')));process.exitCode=1});
