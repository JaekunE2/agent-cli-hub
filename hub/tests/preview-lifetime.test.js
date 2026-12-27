'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');

test('only disconnected idle previews expire, and active operations are protected',async t=>{
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const closed=[],runs=new Map();
  const leases=require('../preview-lease')(runs,{video(){}},'videos');
  const add=(id,op='open')=>{
    const run={id,scope:{op},key:'k',site:{entry:'demo'},close:async()=>closed.push(id)};
    runs.set(id,run);
    leases.touch(run);
    return run;
  };
  const live=add(1),busy=add(2),lost=add(3);
  add(4,'scenario');
  busy.busy=true;
  now+=9*60000;
  leases.touch(live);
  assert.deepEqual(leases.available(['k']).map(row=>row.id),[lost.id]);
  assert.deepEqual(leases.available(['other']),[]);
  now+=2*60000;
  await leases.sweep();
  assert.deepEqual(closed,[3]);
  assert.equal(runs.size,3);
  for(const run of runs.values())clearTimeout(run.expiry);
});

test('older reports remain accessible and only the last reference deletes a recording',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'preview-archive-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const h=require('../preview-history')(dir),key=h.key(dir,{sid:'test'});
  const run={id:randomUUID(),key,scope:{op:'open'},site:{entry:'index.html'},video:true};
  const rows=Array.from({length:11},()=>h.save(run,[]));
  const video=path.join(dir,'data','preview-videos',run.id+'.webm');
  fs.mkdirSync(path.dirname(video));fs.writeFileSync(video,'demo');
  h.video(run);
  assert.equal(h.list(key).length,11);
  assert.deepEqual(h.get(key,rows[0].id).results,[]);
  const active=new Map([[run.id,run]]);
  assert.throws(()=>h.remove(key,rows[0].id,active));
  active.clear();
  assert.throws(()=>h.remove('other',rows[0].id,active));
  for(const row of rows) {
    assert.ok(fs.existsSync(video));
    h.remove(key,row.id,active);
  }
  assert.ok(!fs.existsSync(video));
  assert.equal(h.list(key).length,0);
});
