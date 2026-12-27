'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSessionRoutes}=require('../routes-sessions');

test('only a pending snapshot observes its own closed console read connection',async()=>{
  const jobs=[],sent=[];
  const {handleSessionRoutes}=createSessionRoutes({
    helperCall:(request,closed)=>new Promise(resolve=>{
      jobs.push({request,closed,resolve});
    })
  });
  const read=(pid,res,context='')=>handleSessionRoutes('/api/console/read',
    new URL('http://localhost/api/console/read?pid='+pid+'&context='+context),
    {method:'GET'},res,null,(_,code,frame)=>sent.push([code,frame]),()=>true);
  const first={},second={},third={};
  const results=[read(11,first),read(12,second),read(13,third,'search')];
  await new Promise(done=>setImmediate(done));
  assert.deepEqual(jobs.map(job=>job.request),[
    {op:'read',pid:11,lines:300},{op:'read',pid:12,lines:300},{op:'read',pid:13,lines:2000}
  ]);
  assert.ok(jobs.every(job=>!job.closed()));
  first.destroyed=true;
  second.writableEnded=true;
  assert.deepEqual(jobs.map(job=>!!job.closed()),[true,true,false]);
  for(const job of jobs)job.resolve({ok:true,lines:[String(job.request.pid)]});
  await Promise.all(results);
  assert.deepEqual(sent,[[200,{ok:true,lines:['13']}]]);
});
