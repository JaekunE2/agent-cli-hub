'use strict';
const a=require('node:assert/strict');
const {chromium,devices}=require('../hub/node_modules/playwright');
module.exports=async({api,base,relayUrl,id})=>{
  const url=new URL(base),prefix=url.pathname;
  const m=await fetch(base+'manifest.json');
  a.equal(m.status,200);
  const manifest=await m.json();
  for(const k of ['id','scope','start_url'])a.equal(manifest[k],prefix);
  a(manifest.icons.every(i=>i.src.startsWith(prefix)));
  const {code}=await api('pair-code',{label:'Phone test',role:'full'});
  const paired=await fetch(base+'_pair',{method:'POST',redirect:'manual',
    body:new URLSearchParams({code,label:'Phone test'})});
  a.equal(paired.status,303);
  const cookie=paired.headers.get('set-cookie').split(';')[0],i=cookie.indexOf('=');
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const context=await browser.newContext({...devices['Pixel 5']});
    await context.addCookies([{name:cookie.slice(0,i),value:cookie.slice(i+1),url:base,httpOnly:true}]);
    await context.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
    await context.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
    const tab=await context.newPage(),problems=new Set();
    tab.on('pageerror',e=>problems.add(e.name));
    tab.on('response',r=>{
      if(r.status()>=400)problems.add(r.status()+' '+new URL(r.url()).pathname.replace(prefix,'/'));
    });
    tab.setDefaultTimeout(9000);
    const show=async link=>{
      await tab.goto(link,{waitUntil:'domcontentloaded'});
      await tab.waitForFunction(()=>document.querySelector('#view')?.childElementCount);
      a.equal(await tab.evaluate(()=>window.HUB_RELAY_BASE),prefix.slice(0,-1));
    };
    const ready=tab.waitForResponse(r=>new URL(r.url()).pathname===prefix+'api/gpu');
    await show(base);
    a.equal((await ready).status(),200);
    a.equal(await tab.locator('link[rel=manifest]').getAttribute('href'),prefix+'manifest.json');
    await require('./native-gpu-reconnect.cjs')(tab,prefix);
    await tab.goto('about:blank');
    await api('toggle',{enabled:false});
    const active=await api('toggle',{enabled:true,relayUrl});
    a(active.connected&&active.fixedUrl===base);
    const endpoints=['session/subagents','projects/cli-options','switch/candidates','transcript/questions'];
    const responses=Promise.all(endpoints.map(k=>tab.waitForResponse(r=>new URL(r.url()).pathname===prefix+'api/'+k)));
    await show(base+'?open=session:'+id+'&tab=chat');
    await tab.getByText('답변 179',{exact:true}).first().waitFor();
    a.equal(await tab.evaluate(()=>window.HUB_RELAY_READONLY),false);
    // Smart progress no longer mounts the separate tool stream. Exercise the relay route explicitly.
    a.ok(await tab.evaluate(async sid=>Array.isArray((await api('/api/hooks/events?sessionId='+
      encodeURIComponent(sid),{requireOk:true})).events),id));
    a.equal(await tab.locator('[data-read-only-chat]').count(),0);
    await tab.locator('.chat-reply-bar textarea').first().waitFor({state:'attached'});
    for(const response of await responses)a.equal(response.status(),200,new URL(response.url()).pathname.split('/api/')[1]);
    const toggle=tab.locator('button.smart-switch[aria-checked="false"]:enabled:not([data-unavailable])').first();
    a(await toggle.isEnabled());
    await toggle.click();
    const enabled=tab.locator('button.smart-switch[aria-checked="true"]:enabled').first();
    await enabled.waitFor();
    await tab.reload({waitUntil:'domcontentloaded'});
    await enabled.waitFor();
    await enabled.click();
    await toggle.waitFor();
    a(await toggle.isEnabled());
    await show(new URL(manifest.start_url,base).href);
    a.deepEqual([...problems],[]);
    a.equal((await api('status')).devices.length,1);
    console.log('PASS local CHBook scoped PWA, same pairing after reconnect, mobile deep link and relaunch');
  }finally{await browser.close()}
};
