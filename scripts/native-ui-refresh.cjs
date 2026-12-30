'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({base,key,dir,get,revision,html,tags})=>{
  const {chromium}=require('../hub/node_modules/playwright');
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const tab=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:800}});
    const requests=[],failed=[];
    tab.on('pageerror',e=>failed.push(e.message.slice(0,100)));
    await tab.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==base)return route.abort();
      if(url.pathname.endsWith('.js'))requests.push(url.pathname);
      return route.continue();
    });
    await tab.goto(base+'/?t='+key,{waitUntil:'load',timeout:35000});
    await tab.waitForFunction(()=>document.querySelector('#view')?.childElementCount,null,{timeout:12000});
    a.deepEqual(failed,[]);
    a(!requests.includes('/vault.js'));
    a.equal(await tab.evaluate(()=>typeof window.viewVault),'function');
    const parent=fs.mkdtempSync(path.join(dir,'browse-')),child=path.join(parent,'한글');
    fs.mkdirSync(child);
    await tab.evaluate(folder=>window.openFolderPickerDialog(folder,p=>{window.pickedFolder=p}),parent);
    const choose=tab.locator('[data-fp-pick]').first();
    await choose.click({timeout:7000});
    a.equal(await tab.evaluate(()=>window.pickedFolder),child);
    console.log('PASS authenticated browser folder selection');
    await tab.evaluate(()=>window.viewVault());
    a.equal(requests.filter(s=>s==='/vault.js').length,1);
    a.deepEqual(failed,[]);
    console.log('PASS authenticated desktop startup and on-demand view',tags.length,'bundles');
  }finally{await browser.close()}
  const js=path.join(dir,'public/app.js'),original=fs.readFileSync(js);
  const copy=Buffer.concat([original,Buffer.from('\n/* next release */')]);
  const controller=new AbortController();
  const events=await fetch(base+'/api/events',{headers:{'x-token':key},signal:controller.signal});
  a.equal(events.status,200);
  try{
    fs.writeFileSync(js,copy);
    let changed=false;
    for(let i=0;i<24&&!changed;i++){
      await require('node:timers/promises').setTimeout(500);
      const status=await (await get('/api/overview')).json();
      changed=!!status.uiRevision&&status.uiRevision!==revision;
    }
    a(changed,'active browser should see updated revision without navigation');
  }finally{controller.abort()}
  const next=await (await get('/')).text();
  a(!next.includes('?v='+revision)&&next!==html);
  a.equal((await get(tags[0])).status,200);
  a(original.equals(Buffer.from(await (await get('/app.js?v='+revision)).arrayBuffer())));
  fs.writeFileSync(js,'function broken( {');
  a((await (await get('/')).text())===next);
  fs.writeFileSync(js,'  ');
  a((await (await get('/')).text())===next);
  fs.writeFileSync(js,original);
  a((await (await get('/')).text())===html);
  console.log('PASS previous snapshot, invalid update fallback and repair');
};
