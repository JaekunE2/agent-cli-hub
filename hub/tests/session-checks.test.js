'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const checklist=require('../session-checks');

test('checklist follows session identity, detects stale updates and terminal reuse',t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hub-checks-'));
  t.after(()=>{if(path.dirname(tmp)===path.resolve(os.tmpdir()) && path.basename(tmp).startsWith('hub-checks-'))fs.rmSync(tmp,{recursive:true,force:true});});
  const scope={sessionKey:'term:12',termKey:'term:12',generation:10};
  const list=(input,s=scope)=>checklist(s,'10',input,tmp);
  assert.deepEqual(list(),{revision:0,items:[]});
  const first={revision:0,items:[{text:'검토',done:false}]};
  assert.equal(list(first).revision,1);
  assert.throws(()=>list(first),{status:409});
  assert.throws(()=>list(null,{...scope,generation:12}),{status:409});
  scope.nativeKey='session:codex:abc12345';
  assert.equal(list().items[0].text,'검토');
  const recent={sessionKey:scope.nativeKey,nativeKey:scope.nativeKey};
  assert.equal(list(null,recent).revision,1);
  assert.throws(()=>list({revision:1,items:[{text:'test',done:true,url:'javascript:foo'}]}),{status:400});
  list({revision:1,items:[{text:'검토',done:true}]},recent);
  assert.equal(list().items[0].done,true);
  assert.equal(list(null,{...scope,nativeKey:'session:codex:other123',termKey:'term:13'}).items.length,0);
});
