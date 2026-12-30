'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const reference=require('../hub/schedule-result'),fail=require('../hub/schedule-app-failure');
module.exports=api=>{
  test('CLI JSON, JSONL and fragmented event streams match original output',()=>{
    const stream=[
      {type:'thread.started',thread_id:'abc-123'},
      {type:'item.completed',item:{type:'agent_message',text:'진행 중'}},
      {type:'turn.completed'}
    ].map(v=>JSON.stringify(v)).join('\n');
    for(const [kind,values] of [
      ['codexOutput',[stream,stream+'\n{"type":"turn.failed","message":"failed"}','bad','x'.repeat(131073)]],
      ['cliOutput',['','plain','warning\n{"conversationId":"a","content":["한글"]}',
        '{"error":{"message":"auth"}}','{"session_id":"bad/id","response":"ok"}']]
    ])for(const raw of values){
      function parse(lib){
        const o=lib[kind]();
        for(let i=0;i<raw.length;i+=7)o.feed(raw.slice(i,i+7));
        o.feed('\n');o.finish?.(0);
        return o.result;
      }
      assert.deepEqual(parse(api),parse(reference));
    }
  });
  test('failure summaries are fixed even when stderr contains private paths',()=>{
    for(const stderr of ['429','인증 실패','EACCES','ENOENT','ETIMEDOUT','port already occupied','other','401 429']){
      const r={stderr:stderr+' /private/file'};
      assert.equal(api.failureKind(r),fail.failureKind(r));
      assert.equal(api.appFailure(r),fail.appFailure(r));
      assert.doesNotMatch(api.appFailure(r),/private/);
    }
    assert.equal(api.failureKind({reason:'TIMEOUT',stdout:'429'}),'TIMEOUT');
    assert.equal(api.failureKind({stderr:'401',stdout:'429'}),'auth');
  });
  test('redact quoted fields, paths and literal inputs before UTF-8 truncation',()=>{
    const text='{"password":"private"} token=hidden "C:\\user name\\work" /tmp/output --flag test-marker';
    const out=api.summarize(text+'한'.repeat(1600),['test-marker']);
    assert.doesNotMatch(out,/private|hidden|user name|tmp|test-marker|\ufffd/);
    assert.match(out,/--flag/);
    assert.ok(Buffer.byteLength(out)<=4096);
  });
};
