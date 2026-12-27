'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const read=require('../gitlab-session');
const base='https://gitlab.com/org/project',head='a'.repeat(40);
test('only selected project and current pipeline can be attached',async()=>{
  const site={lab:true,base,branch:'main',call:async path=>{
    if(path.startsWith('/issues?')){
      assert.equal(new URL(base+path).searchParams.get('iids[]'),'8');
      return [{iid:8,title:'first'}];
    }
    if(path.startsWith('/pipelines?'))return [{id:2,sha:head,ref:'main'}];
    if(path.startsWith('/pipelines/2/jobs'))return [{id:10,commit:{id:head},name:'test',status:'failed'}];
    if(path==='/jobs/10/trace')return 'password=example\nfailed test';
    throw Error('unrecognized request');
  }};
  const call=(action,extra={})=>read(site,{action,base,head,...extra},head);
  assert.equal((await call('issues',{query:'#8'})).items[0].url,base+'/-/issues/8');
  assert.equal((await call('jobs')).items[0].url,base+'/-/jobs/10');
  assert.match((await call('trace',{job:10})).trace,/failed test/);
  assert.doesNotMatch((await call('trace',{job:10})).trace,/example/);
  await assert.rejects(call('trace',{job:12}));
  await assert.rejects(call('jobs',{head:'other'}));
  await assert.rejects(call('issues',{base:'https://gitlab.com/another/project'}));
});
