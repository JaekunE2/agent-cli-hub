'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({url,read,app,save,file,row,store,cwd})=>{
  const history='schedules/job/runs';
  const latest=async()=> (await (await read({},history)).json()).items[0];
  const list=await (await read({},'schedules')).json();
  assert.equal(list.capabilities.appOutputRetention.days,30);
  assert.equal(list.items[0].lastRun.hasAppOutput,true);
  const item=await latest();
  assert.equal(item.appOutputStatus,'archived');
  assert.ok(Date.parse(item.appOutputExpiresAt)>Date.now());
  assert.ok(!JSON.stringify(item).includes(JSON.stringify(cwd).slice(1,-1)));
  const result=await read();
  assert.equal(result.status,200);
  assert.match(result.headers.get('content-security-policy'),/^sandbox/);
  assert.equal(await result.text(),'original');
  const partial=await read({range:'bytes=1-3'});
  assert.equal(partial.status,206);
  assert.equal(await partial.text(),'rig');
  assert.equal((await read({range:'bytes=60-'})).status,416);
  assert.match((await read({},url+'?dl=1')).headers.get('content-disposition'),/^attachment/);
  assert.equal((await read({'x-token':'wrong'})).status,401);
  assert.equal((await read({},url.replace('/job/','/other/'))).status,404);
  for(const header of ['x-hub-relay-internal','x-forwarded-for']){
    const headers={[header]:'1'};
    assert.equal((await read(headers)).status,403);
    assert.doesNotMatch(await (await read(headers,history)).text(),/appOutput|hasAppOutput|보고서/);
  }
  for(const extra of [{actions:[]},{createdAt:'changed'},{outputs:{viewDir:'views',viewGlob:'*.txt'}}]){
    save({...app,...extra});
    assert.equal((await read()).status,404);
  }
  save(app);
  fs.writeFileSync(file,'tampered');
  assert.equal((await read()).status,404);
  fs.unlinkSync(file);
  assert.equal((await latest()).appOutputStatus,'evicted');
  row.appOutput.archive.at-=31*86400000;
  store();
  assert.equal((await latest()).appOutputStatus,'expired');
};
