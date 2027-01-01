'use strict';
// Only invalid requests reach the API here. The positive exchange uses
// the native transport test on a disposable listener, never port 4792.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const app={id:'ai-relay',type:'url',entryUrl:'http://127.0.0.1:4792/'};
const seed=(dir,apps=[])=>fs.writeFileSync(path.join(dir,'data/apps.json'),JSON.stringify({apps}));
require('./phase-fixture.cjs')(seed,async({dir,server,post})=>{
  const repo=path.resolve(process.env.HUB_RELAY_FIXTURE||'apps/ai-relay');
  const inspected=await post('apps-store/inspect',{repo});
  a.equal(inspected.status,200);
  const report=await inspected.json();
  a.equal(report.valid,true);
  a.equal(report.manifest.id,app.id);
  a.equal(report.manifest.version,JSON.parse(fs.readFileSync(path.join(repo,'app.json'))).version);
  const base='webapps/ai-relay/',api=base+'team',url=base+'view/?integrated&compact=1';
  const invalid={action:'state',value:{}};
  for(const apps of [[],[{...app,enabled:false}],[{...app,entryUrl:'http://127.0.0.1:43890/'}],[{...app,id:'other'}]]){
    seed(dir,apps);
    a.equal((await post(api,invalid)).status,403);
  }
  seed(dir,[app]);
  for(const key of ['x-hub-relay-role','cf-connecting-ip','x-real-ip','x-forwarded-for']){
    a.equal((await post(api,invalid,{[key]:'test'})).status,403);
  }
  for(const body of [invalid,{action:'direct',value:'bad'},{action:'mission',value:{},url:'other'}]){
    a.equal((await post(api,body)).status,400);
  }
  a.equal((await post(api,{action:'integrated',value:{question:'a'.repeat(61000)}})).status,413);
  a.equal((await server.api(api,{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,401);
  const view=await server.api(url);
  a.equal(view.status,200);
  a.match(view.headers.get('content-security-policy'),/frame-ancestors 'self'/);
  a.match(view.headers.get('content-security-policy'),/frame-src 'none'/);
  a.doesNotMatch(await view.text(),/credentialless|<iframe/i);
  console.log('PASS AI Relay manifest, registration, local-only API, size and action limits, frame policy');
}).catch(e=>{console.error(e.stack.split('?t=')[0]);process.exitCode=1});
