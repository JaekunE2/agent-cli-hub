'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,dir,key,base,rows})=>{
  const file=path.join(dir,'data/apps.json'),runs=path.join(dir,'data/app-runs.json');
  const before=fs.readFileSync(file),history=fs.existsSync(runs)?fs.readFileSync(runs):null;
  const saved=rows.health,id='runtime-fixture',url='apps/'+id+'/runtime';
  const app={id,type:'url',entryUrl:'http://127.0.0.1:{{APP_PORT}}/private?x=hidden-data',
    healthPath:'/health',env:{APP_PORT:new URL(base).port},storeSource:{manifestId:'demo'}};
  const write=patch=>fs.writeFileSync(file,JSON.stringify({apps:[{...app,...patch}],sources:[]}));
  async function read(){
    const r=await h.api(url);a.equal(r.status,200);
    const raw=await r.text();a.ok(!raw.includes('hidden-data'));
    return JSON.parse(raw);
  }
  try{
    write({});
    a.equal((await h.api(url,{headers:{'x-token':key,'x-real-ip':'192.0.2.1'}})).status,403);
    a.equal((await h.api('apps/absent/runtime')).status,404);
    rows.health={app:'demo',version:'v2.1.3',extra:'hidden-data'};
    let state=await read();a.equal(state.state,'available');a.equal(state.runningVersion,'v2.1.3');
    rows.health.app='other';
    state=await read();a.equal(state.state,'startFailed');a.equal(state.failureKind,'port');
    a.equal(state.port,new URL(base).port);
    rows.health={app:'demo',version:'v1',extra:'x'.repeat(20000)};
    a.equal((await read()).state,'startFailed');
    write({entryUrl:'https://example.invalid/'});
    a.equal((await read()).state,'external');
    write({type:'report',entryUrl:'',healthPath:''});
    a.equal((await read()).state,'inactive');
    fs.writeFileSync(runs,JSON.stringify({[id]:[
      {actionId:'start',status:'error',stderr:'ENOENT hidden-data'},
      {actionId:'__update__',status:'ok',startedAt:'2026-01-02',stdout:'hidden-data'},
      {actionId:'__setup__',status:'error',startedAt:'2026-01-01',stderr:'hidden-data'}
    ]}));
    state=await read();a.equal(state.failureKind,'runtime');
    a.equal(state.update.status,'ok');a.ok(!state.setup);
    console.log('PASS runtime health, port conflict, limits, external URL and redacted status');
  }finally{
    fs.writeFileSync(file,before);
    if(history)fs.writeFileSync(runs,history);else fs.rmSync(runs,{force:true});
    if(saved===undefined)delete rows.health;else rows.health=saved;
  }
};
