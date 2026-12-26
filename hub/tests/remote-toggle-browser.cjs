'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./side-hub-process.cjs')();
  const browser=await chromium.launch({args:['--disable-gpu']});
  let release;
  try{
    await app.boot();
    const p=await browser.newPage({viewport:{width:390,height:740}});
    const blocked=new Promise(r=>release=r);
    const images=[],errors=[];
    p.setDefaultTimeout(8000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>localStorage.setItem('ach-style','plain'));
    await p.route('**/hub-toggle.webp?*',async route=>{
      images.push(route.request().url());
      await blocked;
      await route.continue();
    });
    await p.goto(app.url+'/#home',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>booted);
    const sizes=await p.evaluate(()=>{
      const js=performance.getEntriesByType('resource').find(e=>e.name.includes('hub-bundle.js'));
      return [js.encodedBodySize,js.decodedBodySize];
    });
    assert.equal(images.length,0);
    await p.evaluate(()=>loadSakuga());
    const assets=await p.evaluate(()=>performance.getEntriesByType('resource')
      .filter(x=>/sakuga-(core|hub|controls)\.js/.test(x.name)).map(x=>x.encodedBodySize));
    assert.equal(assets.length,3);
    console.log('Sakuga scripts',assets);
    const image=p.waitForResponse('**/hub-toggle.webp?*').catch(()=>null);
    await p.evaluate(()=>{
      window.tog=document.createElement('sakuga-toggle');
      document.body.append(tog);
      tog.checked=true;
    });
    assert.ok(await p.evaluate(()=>tog.b.getAttribute('aria-checked')==='true' &&
      getComputedStyle(tog.b,'::before').left==='64px'));
    release();
    const res=await image;
    assert.equal(res.status(),200);
    assert.match(res.headers()['cache-control'],/immutable/);
    await p.waitForFunction(()=>tog.b.classList.contains('painted')&&tog.shown===42);
    await p.evaluate(()=>{tog.checked=false;document.body.append(document.createElement('sakuga-toggle'));});
    await p.waitForFunction(()=>tog.shown===0);
    assert.equal(images.length,1);
    assert.deepEqual(errors,[]);
    console.log('PASS toggle loaded once, JS gzip and decoded bytes',sizes,'WebP',res.headers()['content-length']);
  }finally{release?.();await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
