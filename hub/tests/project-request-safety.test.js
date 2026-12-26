'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const guard=require('../restart-guard');

test('poll after lost acknowledgement does not relaunch and preserves original errors',async()=>{
  let release,starts=0;
  const hub={terms:new Map()};
  const run=require('../project-requests')(hub,{},{
    async handleSessionRoutes(path,url,req,res,body,send,auth){
      assert.ok(auth(req,url));
      assert.equal((await body()).taskId,'a');
      starts++;
      await new Promise(resolve=>{release=resolve;});
      send(res,409,{error:'changed',delivery:'not-sent'});
    }});
  const path='/api/projects/start';
  const call=async(taskId='a',lookup=false,id='a')=>{
    let result;
    const url=new URL('http://localhost'+path+'?receipt='+id.repeat(32)+(lookup?'&lookup=1':''));
    await run(path,url,{method:'POST'},null,async()=>({taskId}),(_,code,data)=>result={code,...data},()=>true);
    return result;
  };
  assert.equal((await call()).code,202);
  assert.equal(guard(hub).safeToRestart,false);
  assert.equal((await call()).code,202);
  assert.equal((await call('b')).code,409);
  assert.equal((await call('a',true,'b')).code,404);
  release();
  await new Promise(setImmediate);
  assert.equal(guard(hub).safeToRestart,true);
  assert.equal((await call('',true)).status,409);
  assert.equal((await call()).result.delivery,'not-sent');
  assert.equal(starts,1);
});

test('separate PTY does not mask dashboard jobs',()=>{
  const jobs=new Map([['x',{status:'running'}]]);
  const hub={getPtyHostPid:()=>100,_sidechatJobs:jobs,structuredChat:{activeStates:()=>({id:'busy'})},
    projectStartCount:()=>1,projectWorkCount:()=>2};
  assert.equal(guard(hub).blockers.length,4);
  assert.equal(guard({terms:new Map([['1',{_projectDispatchPending:true}]])}).safeToRestart,false);
  assert.ok(guard({terms:new Map([['1',{exited:null}]])}).safeToRestart);
});

test('shutdown rejects active work even with a resident PTY host',async()=>{
  const hub={terms:new Map(),getPtyHostPid:()=>123,projectStartCount:()=>1};
  const {handleSystemRoutes}=require('../routes-system').createSystemRoutes(hub);
  for(const route of ['/api/restart-guard','/api/shutdown','/api/desktop/shutdown']){
    let result;
    await handleSystemRoutes(route,new URL('http://localhost'+route),
      {method:route.endsWith('guard')?'GET':'POST',headers:{}},null,async()=>({}),
      (_,code,body)=>result={code,...body},()=>true);
    assert.equal(result.code,route.endsWith('guard')?200:409);
    assert.equal(result.safeToRestart,false);
    assert.equal(result.blockers.length,1);
    assert.ok(!hub.stopping);
  }
});
