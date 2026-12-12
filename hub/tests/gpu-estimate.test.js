'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const timing=require('../public/gpu-time');
test('GPU duration and clock use the Hub date across midnight',()=>{
  const now=Date.UTC(2026,11,12,14,30);
  for(const s of [90,'90m','1h30m','1.5H','1h 30m']) assert.equal(timing.duration(s),90);
  for(const s of ['0','-',true,'','h30','-2h','1h1h','99a','1e5']) assert.equal(timing.duration(s),null);
  for(const s of ['24:15','12:71','13:8','23:58:00']) assert.equal(timing.until(s,null,now,-540),null);
  assert.equal(timing.until('01:00',null,now,-540),90);
  assert.equal(timing.until('01:00',now-6e5,now,-540),100);
  assert.equal(timing.finish(now-6e5,6e5,now),now+3e5);
});
test('a newly granted GPU cannot be released by a stale wait cancellation',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-gpu-est-'));
  const file='q.json';
  const data={tickets:[{id:'g1',gpu:'local:0',status:'granted',grantedAt:Date.now()}],durationsSeeded:true};
  fs.writeFileSync(path.join(dir,file),JSON.stringify(data));
  t.after(()=>{fs.unlinkSync(path.join(dir,file));fs.rmdirSync(dir);});
  const queue=require('../gpu')({dir,file,config:{}});
  const call=async(route,body)=>{
    const p='/api/gpu/'+route;
    let code;
    await queue.handle(p,new URL('http://localhost'+p),{method:'POST'},async()=>({id:'g1',...body}),status=>code=status);
    return code;
  };
  assert.equal(await call('release',{byUser:true,expectedStatus:'waiting'}),409);
  assert.equal(await call('est',{until:'24:05'}),400);
  assert.equal(await call('est',{est:'1h30m'}),200);
  const [job]=JSON.parse(fs.readFileSync(path.join(dir,file))).tickets;
  assert.equal(job.status,'granted');
  assert.equal(job.estMin,90);
});
