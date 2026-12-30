'use strict';
const {chromium}=require('../hub/node_modules/playwright');
const assert=require('node:assert/strict');

module.exports=async function inspect(base,headers,lang){
  const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:800}});
    await page.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await page.routeWebSocket('**/*',ws=>{
      if(new URL(ws.url()).host===new URL(base).host)ws.connectToServer();
      else ws.close();
    });
    const errors=[],missing=[];
    page.on('pageerror',e=>errors.push([e.name,e.stack?.match(/\/[\w-]+\.js:\d+:\d+/)?.[0]]));
    page.on('response',res=>{
      const p=new URL(res.url()).pathname;
      if(res.status()>=400&&/\.(css|js)$/.test(p))missing.push(p);
    });
    try{
      await page.goto(base+'/?t='+encodeURIComponent(headers['x-token']),{waitUntil:'domcontentloaded',timeout:45000});
      await page.waitForFunction(()=>typeof viewProjects==='function',null,{timeout:12000});
      await page.waitForFunction(()=>document.documentElement.dataset.theme==='matrix'
        && document.documentElement.dataset.matrixRain==='still',null,{timeout:12000});
      await page.evaluate(()=>viewProjects());
      await page.waitForFunction(()=>document.body.innerText.includes('테스트'),null,{timeout:12000});
      await page.waitForTimeout(750);
    }catch{throw Error('Dashboard load failed: '+lang)}
    finally{console.log('Dashboard',lang,errors.slice(0,5),missing.slice(0,5))}
    assert.equal(missing.length,0);
    assert.equal(errors.length,0);
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    assert.ok(await page.locator('#sidebar').isVisible());
    assert.ok(await page.locator('#view .pj').first().isVisible());
    await page.evaluate(()=>openSharedLibrary());
    await page.locator('.mw-grid [data-results] button').filter({hasText:'hub-check'}).first().click({timeout:12000});
    await page.locator('.shared-reading').first().waitFor({timeout:12000});
    assert.equal(await page.locator('.mw-grid [data-results] button').count(),4);
    await page.locator('.shared-reading button').first().click();
    await page.locator('[data-doc] > small').filter({hasText:'개념/조석.md'}).waitFor({timeout:12000});
    await page.locator('[data-neighbor]').filter({hasText:'hub-check'}).click();
    await page.locator('[data-neighbor]').filter({hasText:'sample'}).click();
    assert.equal(await page.locator('[data-doc] > small').first().innerText(),'raw/sample.md');
    for(const width of [1280,390]){
      await page.setViewportSize({width,height:800});
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    }
    assert.equal(errors.length,0);
  }finally{await browser.close()}
};
