'use strict';
module.exports=function check(store){
  const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-store-'));
  const file=path.join(dir,'예약.json'),owner=path.join(dir,'claim.json');
  try{
    const first=store.openStore(file),stale=store.openStore(file);
    assert.equal(first.commit(first.snapshot()),1);
    assert.throws(()=>stale.commit(stale.snapshot()),{code:'SCHEDULE_CONFLICT'});
    assert.equal(stale.snapshot().seq,0);
    assert.equal(store.openStore(file).snapshot().seq,1);
    assert.throws(()=>first.commit({...first.snapshot(),runs:[{}]}),{code:'INVALID_SCHEDULE_STORE'});
    const before=fs.readFileSync(file,'utf8');
    fs.writeFileSync(file,before+' ');
    assert.throws(()=>first.commit(first.snapshot()),{code:'SCHEDULE_CONFLICT'});
    assert.equal(fs.readFileSync(file,'utf8'),before+' ');
    assert.deepEqual(fs.readdirSync(dir),['예약.json']);
    assert.equal(store.read(owner),undefined);
    store.publish(owner,{id:1},fs.linkSync);
    assert.throws(()=>store.publish(owner,{id:2},fs.linkSync),{code:'EEXIST'});
    assert.deepEqual(store.read(owner),{id:1});
    assert.throws(()=>store.publish(path.join(dir,'gone','claim.json'),{},fs.linkSync,false),{code:'ENOENT'});
    store.publish(owner,{id:3});
    assert.deepEqual(store.read(owner),{id:3});
    const data={runs:[{id:'held',scheduleId:'a',reason:'WORKER_UNCERTAIN',status:'interrupted'}],
      schedules:['a','b'].map(id=>({id,state:'archived'})),manualRequests:{}};
    store.prune(data,Date.now());
    assert.deepEqual(data.schedules.map(s=>s.id),['a']);
    console.log('Schedule storage passed');
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
};
