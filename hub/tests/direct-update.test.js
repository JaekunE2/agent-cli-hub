'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fixture=require('./direct-poll-fixture.cjs');

test('transcript rows and live CLI replies advance independently, legacy clients keep full reads',async t=>{
  const {id,doc,job,history,read,close}=fixture();
  t.after(close);
  history.save(id,{id:'dc-done',ts:1,status:'done',reply:'x'.repeat(9000)});
  const query={id,directMode:'delta',rows:'new'};
  const first=await read(query);
  const legacy=await read({id});
  assert.equal(first.directCalls.length,2);
  Object.assign(query,{ifTag:first.etag,directRev:first.directRev,rows:first.rowRevision});
  job.reply+=' 확인';
  const live=await read(query);
  assert.ok(live.unchanged && !live.messages && !live.directCalls);
  assert.deepEqual(live.directDelta,{base:first.directRev,parts:[{jobId:job.id,offset:2,text:' 확인'}]});
  const old=await read({id,ifTag:legacy.etag,directRev:legacy.directRev});
  assert.equal(old.messages.length,120);
  assert.equal(old.directCalls.at(-1).reply,job.reply);
  doc.msgs[119].text='동시 변경';
  job.reply+=' 중';
  const changed=await read({...query,directRev:live.directRev});
  assert.equal(changed.rowBase,first.rowRevision);
  assert.equal(changed.messages.at(-1).text,'동시 변경');
  assert.equal(changed.directDelta.parts[0].text,' 중');
  job.status='done';
  const done=await read({...query,ifTag:changed.etag,directRev:changed.directRev});
  assert.ok(done.unchanged);
  assert.equal(done.directCalls.at(-1).status,'done');
});

test('CLI offsets are scoped, bounded and recover from missed reads',()=>{
  const {history,id,job,jobs,close}=fixture();
  try{
    const next={...job,id:'parallel'};
    jobs.set(next.id,next);
    history.save(id,{id:'dc-parallel',jobId:next.id,ts:2,status:'running'});
    const update=rev=>history.update([id],rev,true);
    const first=update();
    job.reply+=' 🙂';
    next.reply+=' B';
    const step=update(first.directRev);
    assert.deepEqual(step.directDelta.parts.map(p=>p.text),[' 🙂',' B']);
    assert.deepEqual(history.update(['other'],step.directRev,true).directCalls,[]);
    for(let i=0;i<50;i++){job.reply+='.';update()}
    assert.equal(update(first.directRev).directCalls.at(-1).reply,job.reply);
    job.reply='z'.repeat(150001);
    const full=update();
    assert.equal(full.directCalls.at(-1).reply.length,150000);
    job.reply+='…';
    assert.deepEqual(update(full.directRev),{directRev:full.directRev});
    job.reply='새 작업';
    assert.equal(update(full.directRev).directCalls.at(-1).reply,job.reply);
  }finally{close()}
});
