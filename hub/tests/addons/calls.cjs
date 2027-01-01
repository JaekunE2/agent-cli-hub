'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const check=async(p,enabled)=>{
  const status=await p.evaluate(()=>({
    on:!!state.callDigest,
    registered:typeof window.HubPlugins?.views?.calls==='function',
    nav:window.HubPlugins.nav().filter(n=>n.key==='calls').length
  }));
  a.deepEqual(status,{on:enabled,registered:enabled,nav:+enabled});
  const asset=await p.request.get(new URL('/plugins/call-digest/ui.js',p.url()).href);
  a.equal(asset.status(),enabled?200:404);
  a.equal((await asset.text()).includes("id: 'call-digest'"),enabled);
  if(!enabled)a.equal(await p.locator('[data-side-app-chip][data-key="calls"],#cdDay,#cdUp').count(),0);
};
exports.enabled=p=>check(p,true);
exports.off=async({dir,open,restart})=>{
  const config=dir+'/config.json';
  const before=JSON.parse(fs.readFileSync(config,'utf8'));
  delete before.callDigest;
  fs.writeFileSync(config,JSON.stringify(before));
  await restart();
  for(const width of [1280,390]){
    const page=await open(width,null,width===390);
    await check(page,false);
    a.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await page.close();
    console.log('PASS calls disabled after restart, no menu or loaded UI',width);
  }
};
