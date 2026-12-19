'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {read}=require('../work-summary');
test('open same-named pins separately, relink only missing files in the original session',async t=>{
  const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'pin-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const files=['private1','private2','moved'].map(name=>{
    const sub=path.join(dir,name);
    fs.mkdirSync(sub);
    return path.join(sub,'report.md');
  });
  const [a,b,c]=files;
  const store=require('../artifacts')({dir,index:new Map()});
  const hub={artifacts:store,projects:{list:()=>[],hidden:()=>new Set()},
    appsMod:()=>({loadRuns:()=>({}),scheduleApps:()=>[],loadStore:()=>({apps:[]}),scheduleOutputs:()=>new Map()})};
  const summary=async(host='localhost:123')=>(await read({socket:{remoteAddress:'127.0.0.1',localPort:123},headers:{host}},hub)).rows;
  for(const f of [a,b]){
    fs.writeFileSync(f,'ok');
    store.pinFile('abc',f,'demo');
  }
  const rows=await summary();
  assert.equal(rows.length,2);
  assert.notEqual(rows[0].pinId,rows[1].pinId);
  assert.doesNotMatch(JSON.stringify(rows),/private/);
  assert.deepEqual(await summary('remote'),[]);
  const {pinId,linkedAt}=(await store.list('abc')).find(r=>r.path===a);
  const change=async(session,file)=>{
    let code;
    await store.handle('/api/artifacts/add',null,{method:'POST'},null,
      async()=>({session,path:file,replacePin:pinId}),n=>{code=n;});
    return code;
  };
  assert.equal(await change('abc',b),409);
  fs.renameSync(a,c);
  const missing=(await summary()).find(r=>r.pinId===pinId);
  assert.equal(missing.state,'missing');
  assert.equal(missing.result,false);
  assert.equal(await change('xyz',c),409);
  assert.equal(await change('abc',b),409);
  assert.equal(await change('abc',c),200);
  assert.equal(await change('abc',c),409);
  const saved=await require('../artifacts')({dir,index:new Map()}).list('abc');
  assert.equal(saved.length,2);
  assert.equal(saved.find(r=>r.path===c).linkedAt,linkedAt);
  assert.equal(saved.find(r=>r.path===c).title,'demo');
  assert.ok((await summary()).every(r=>r.result));
});
