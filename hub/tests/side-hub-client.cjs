'use strict';
const assert=require('node:assert/strict');
module.exports=async function open(f){
  const browser=await require(process.env.HUB_PLAYWRIGHT||'playwright').chromium.launch({args:['--disable-gpu']});
  const errors=[];
  try {
    const page=await browser.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror',error=>errors.push(error.message.slice(0,120)));
    let launches=0,queries=0,req,restart;
    const {setTimeout:delay}=require('node:timers/promises');
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==f.url)return route.abort();
      if(url.pathname==='/api/term/new'){
        launches++;
        req=route.request().postDataJSON();
        await route.fetch();
        await f.stop();
        restart=delay(450).then(()=>f.boot());
        return route.abort('connectionreset');
      }
      if(url.pathname==='/api/term/launch')queries++;
      return route.continue();
    });
    await page.goto(f.url);
    await page.waitForFunction(()=>booted && state.features.launchReceipts);
    const t=await page.evaluate(cwd=>api('/api/term/new',{method:'POST',body:{
      kind:'cmd',cwd,title:'side test'
    }}),f.home);
    const next=await restart;
    await page.evaluate(()=>refreshOverview());
    assert.equal(await page.evaluate(()=>uiUpdateAvailable),false);
    assert.equal(await page.evaluate(()=>loadedUiRevision),next.uiRevision);
    assert.ok(next.uiRevision);
    assert.equal(t.replayed,true);
    assert.ok(req.launchId);
    assert.equal(launches,1);
    assert.ok(queries>1);
    assert.deepEqual(errors,[]);
    console.log('PASS browser recovered dropped launch response without a second spawn');
    await require('./side-hub-preview.cjs')(page,t);
    assert.deepEqual(errors,[]);
    return {t,req};
  } finally {await browser.close();}
};
