'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-cache-'));
const key=require('node:crypto').randomUUID();
const cache=path.join(dir,'data/ui-cache/local-0.js.pack');
async function load(){
  const host=await require('./native-server-fixture.cjs')(dir,key,null,null,'side');
  try{
    const get=(url,encoding)=>fetch('http://127.0.0.1:'+host.port+url,{headers:{'x-token':key,'accept-encoding':encoding}});
    const html=await (await get('/','identity')).text();
    const route=html.match(/src="(\/hub-bundle-0\.js[^"]*)"/)[1];
    const identity=await get(route,'gzip;q=0');
    a(!identity.headers.has('content-encoding'));
    const bytes=Buffer.from(await identity.arrayBuffer());
    const requests=await Promise.all(Array.from({length:4},()=>get(route,'gzip')));
    for(const res of requests){
      a.equal(res.headers.get('content-encoding'),'gzip');
      a(bytes.equals(Buffer.from(await res.arrayBuffer())));
    }
    return fs.readFileSync(cache);
  }finally{await host.stop(true)}
}
async function run(){
  require('./native-ui-fixture.cjs')(dir);
  fs.writeFileSync(path.join(dir,'.token'),key);
  const plugin=path.join(dir,'plugins/mobile-web/ui.js');
  const saved=fs.readFileSync(plugin);
  fs.writeFileSync(plugin,'function bad( {');
  const host=await require('./native-server-fixture.cjs')(dir,key,null,null,'side');
  try{
    const page=async()=> (await fetch('http://127.0.0.1:'+host.port+'/?hubRetry=1',{headers:{'x-token':key}})).text();
    const base=await page();
    a(base.includes('/app.js?v=')&&!base.includes('/plugins/mobile-web/ui.js'));
    fs.writeFileSync(plugin,saved);
    const fixed=await page();
    a(fixed.includes('/plugins/mobile-web/ui.js'));
    fs.writeFileSync(plugin,'bad( {');
    a((await page())===fixed);
  }finally{fs.writeFileSync(plugin,saved);await host.stop(true)}
  console.log('PASS cold plugin isolation, repair and last good fallback');
  const original=await load();
  const stamp=fs.statSync(cache).mtimeMs;
  a(original.equals(await load()));
  a.equal(stamp,fs.statSync(cache).mtimeMs);
  const damaged=Buffer.from(original);
  damaged[40]^=1;
  fs.writeFileSync(cache,damaged);
  a(original.equals(await load()));
  console.log('PASS signed UI cache reuse, corruption recovery and concurrent gzip negotiation');
}
run().finally(()=>fs.rmSync(dir,{force:true,recursive:true})).catch(e=>{console.error(e);process.exitCode=1});
