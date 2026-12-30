'use strict';
const a=require('node:assert/strict');
module.exports=async({html,csp,node})=>{
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    for(const width of [360,1280]){
      const page=await browser.newPage({viewport:{width,height:680},serviceWorkers:'block'});
      page.setDefaultTimeout(3500);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',route=>{
        const u=new URL(route.request().url());
        if(u.origin!=='http://localhost')return route.abort();
        if(u.pathname==='/diagram')return route.fulfill({body:html,contentType:'text/html; charset=utf-8',
          headers:{'content-security-policy':csp}});
        return route.fulfill({body:'<style>body{margin:0}iframe{border:0;width:100%;height:650px}</style>'+
          '<script>addEventListener("message",e=>window.received=e.data)</script>'+
          '<iframe sandbox="allow-scripts" src="/diagram"></iframe>',contentType:'text/html'});
      });
      await page.goto('http://localhost/');
      const d=page.frameLocator('iframe'),button=d.locator('[data-source="'+node+'"]');
      const check=async()=>a(await d.locator('html').evaluate(e=>e.scrollWidth<=e.clientWidth));
      await check();
      await d.locator('[data-zoom]').click();
      a.equal(await d.locator('[data-zoom]').getAttribute('aria-pressed'),'true');
      await check();
      await d.locator('[data-fit]').click();
      a.equal(await d.locator('[data-fit]').getAttribute('aria-pressed'),'true');
      await d.locator('#files-api > summary').click();
      await button.click();
      await page.waitForFunction(()=>window.received);
      a.deepEqual(await page.evaluate(()=>window.received),{type:'hub-diagram-source',node});
      await check();a.deepEqual(errors,[]);
      await page.close();
    }
    console.log('PASS diagram mobile/desktop CSP sandbox, zoom, fit, evidence and width');
  }finally{await browser.close()}
};
