'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict'),start=require('./native-server-fixture.cjs');
require('./usage-fixture.cjs')(async(url,s)=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'rust-dashboard-'));
  const key=require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(cwd,'.token'),key,{flag:'wx',mode:0o600});
  const {api,stop}=await start(cwd,key,null,url);
  try{
    for(const route of ['usage','usage/accounts','services/usage/start']){
      const method=route.includes('start')?'POST':'GET';
      assert.equal((await api(route,{method,headers:{}})).status,401);
    }
    const get=async route=>(await api(route)).json();
    const post=(route,b)=>api(route,{method:'POST',body:JSON.stringify(b)});
    assert((await (await post('services/usage/start',{})).json()).alreadyRunning);
    assert.equal((await get('overview')).services.usage.state,'online');
    const reports=await Promise.all(Array.from({length:12},()=>get('usage')));
    assert(reports.every(v=>v.available));
    assert.equal(s.reports,1);
    assert.doesNotMatch(JSON.stringify(await get('usage/accounts')),/fake|private/);
    assert.equal((await post('usage/accounts',{action:'delete',id:'..'})).status,400);
    for(const body of [{account:{id:'a'}},{action:'delete',id:'a'}]){
      assert.equal((await post('usage/accounts',body)).status,200);
      assert((await get('usage')).available);
    }
    assert.equal(s.reports,3);
    assert.equal(s.writes,2);
    s.bad=true;
    assert((await get('usage?force=1')).stale);
  }finally{
    await stop(true);
    fs.unlinkSync(path.join(cwd,'.token'));
    fs.rmdirSync(cwd);
  }
  console.log('Native Hub dashboard routes passed');
}).catch(e=>{console.error(e);process.exitCode=1});
