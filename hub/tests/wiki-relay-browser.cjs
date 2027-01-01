'use strict';
const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  let app;
  try {
    app=await require('./wiki-fixture')();
    const p=await b.newPage({...devices['Pixel 7'],viewport:{width:360,height:780}});
    p.setDefaultTimeout(6500);
    const prefix='/h/test-hub',misses=[],loaded=new Set(),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('?')[0])});
    await p.routeWebSocket('**/*',()=>{});
    await p.addInitScript(base=>{
      window.HUB_RELAY=window.QUICK_TUNNEL=true;
      window.HUB_RELAY_BASE=base;
      const get=window.fetch.bind(window);
      window.fetch=(u,o)=>get(typeof u==='string'&&u.startsWith('/api/')?base+u:u,o);
    },prefix);
    await p.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==app.url)return route.abort();
      if(!url.pathname.startsWith(prefix+'/')){
        if(/wiki.*\.(?:js|css)$/.test(url.pathname))misses.push(url.pathname);
        return route.fulfill({status:404,body:''});
      }
      url.pathname=url.pathname.slice(prefix.length);
      if(url.pathname==='/'){
        const html=await (await fetch(app.url)).text();
        return route.fulfill({contentType:'text/html',body:html.replace(/(src|href)="\//g,'$1="'+prefix+'/')});
      }
      if(/wiki.*\.(?:js|css)$/.test(url.pathname))loaded.add(url.pathname);
      return route.continue({url:url.href});
    });
    await p.goto(app.url+prefix+'/?open=t:1&tab=chat');
    await p.waitForFunction(()=>booted);
    await p.tap('#btnMenu');
    const entry=p.locator('[data-sgrp-note=a]');
    assert.equal((await entry.innerText()).trim(),'위키');
    const hit=await entry.boundingBox();
    assert.ok(hit.width>=44 && hit.height>=44);
    await entry.tap();
    await p.locator('.drw-panel article').first().waitFor();
    assert.deepEqual(misses,[]);
    const modules='archive commands draft editor events images import insert layout map media menu move nav proof purify queue render tools widgets';
    assert.deepEqual(loaded,new Set(['/group-wiki.js','/memory-wiki.js','/wiki-blocks.css',
      ...modules.split(' ').map(n=>'/wiki-'+n+'.js')]));
    await p.tap('[data-note-mode]');
    await p.fill('.group-note-editor','Mobile edit');
    await p.tap('[data-note-save]');
    await p.locator('.group-note-preview:visible').filter({hasText:'Mobile edit'}).waitFor();
    await p.tap('[data-note-use]');
    assert.match(await p.locator('[data-chat-prompt]').first().inputValue(),/Mobile edit/);
    await p.tap('[data-chat-tools]');
    await p.getByRole('menuitem',{name:'그룹 위키'}).tap();
    await p.tap('[data-add]');
    await p.fill('[data-title]','Mobile HTML');
    await p.tap('[data-more]');
    await p.selectOption('[data-format]','html');
    await p.tap('[data-more]');
    await p.tap('[data-source]');
    await p.fill('.group-note-editor','<p><b>Test</b></p>');
    await p.tap('[data-note-save]');
    await p.locator('.group-note-preview:visible b').waitFor();
    await p.tap('[data-delete]');
    await p.tap('.hub-confirm [value=ok]');
    await p.tap('[data-undo-delete]');
    assert.equal(await p.locator('.group-note-preview:visible b').innerText(),'Test');
    assert.deepEqual(misses,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS mobile relay: sidebar, chat tools, HTML, save, insert, undo delete');
  }finally{try{await b.close()}finally{await app?.close()}}
})().catch(e=>{console.error(e.message.split('?')[0],e.stack?.match(/wiki-relay-browser\.cjs:\d+/)?.[0]);process.exitCode=1})
