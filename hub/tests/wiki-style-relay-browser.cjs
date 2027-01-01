'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    if(!/^\/h\/[\w-]+\/$/.test(url.pathname))return;
    res.setHeader('content-type','text/html; charset=utf-8');
    res.end(html.replace(/(src|href)="\//g,'$1="'+url.pathname));
    return true;
  });
  const html=await (await fetch(app.url)).text();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const prefix of ['', '/h/test-hub', '/h/path-only']){
      const p=await b.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true,serviceWorkers:'block'});
      p.setDefaultTimeout(7500);
      const styles=[],errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('?')[0])});
      if(prefix)await p.addInitScript(base=>{
        window.HUB_RELAY=window.QUICK_TUNNEL=true;
        if(base==='/h/test-hub')window.HUB_RELAY_BASE=base+'/';
        const get=window.fetch.bind(window);
        window.fetch=(u,o)=>get(typeof u==='string'&&u.startsWith('/api/')?base+u:u,o);
      },prefix);
      await p.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==app.url)return route.abort();
        if(url.pathname.endsWith('/wiki-blocks.css'))styles.push(url.pathname);
        if(!url.pathname.startsWith(prefix+'/'))return route.fulfill({status:404,body:''});
        url.pathname=url.pathname.slice(prefix.length);
        if(url.pathname==='/')return route.continue();
        return route.continue({url:url.href});
      });
      await p.goto(app.url+prefix+'/');
      await p.waitForFunction(()=>booted);
      assert.deepEqual(styles,[]);
      const css=p.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/wiki-blocks.css'));
      await p.evaluate(async()=>{
        await import('./wiki-render.js');
        openMemoryWiki(async()=>({pages:[]}));
      });
      assert.equal((await css).status(),200);
      assert.deepEqual(styles,[prefix+'/wiki-blocks.css']);
      const link=p.locator('link[data-wiki-style]');
      assert.equal(await link.count(),1);
      await p.waitForFunction(()=>document.querySelector('link[data-wiki-style]').sheet?.cssRules.length);
      assert.deepEqual(errors,[]);
      console.log(styles[0],'loaded once');
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
