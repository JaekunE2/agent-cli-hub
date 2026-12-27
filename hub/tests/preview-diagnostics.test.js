'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {observeErrors}=require('../preview-diagnostics');

test('PC fetch aborted during mobile navigation does not mask real mobile failures',()=>{
  const page=new EventEmitter(), log=[], origin='http://127.0.0.1:8100';
  const reset=observeErrors(page,{origin},msg=>log.push(msg));
  const request=()=>({url:()=>origin+'/save',resourceType:()=>'fetch'});
  const pc=request(),mobile=request();
  page.emit('request',pc);
  page.emit('response',{request:()=>pc,status:()=>200});
  reset();
  page.emit('request',mobile);
  page.emit('requestfailed',pc);
  assert.deepEqual(log,[]);
  page.emit('requestfailed',mobile);
  assert.deepEqual(log,['요청 실패 · fetch']);
});

test('a transient capture error retries only the screenshot and only once',async()=>{
  const {frame}=require('../preview-check');
  let attempts=0;
  const page={evaluate:async()=>false,viewportSize:()=>({}),isClosed:()=>false,
    screenshot:async()=>{
      if(++attempts!==2)throw Error('Unable to capture screenshot');
      return Buffer.from('ok');
    }};
  const run={page,incidents:[],actions:[]};
  assert.equal((await frame(run)).image,Buffer.from('ok').toString('base64'));
  await assert.rejects(frame(run),/Unable to capture/);
  assert.equal(attempts,4);
  page.isClosed=()=>true;
  await assert.rejects(frame(run),/Unable to capture/);
  assert.equal(attempts,5);
});
