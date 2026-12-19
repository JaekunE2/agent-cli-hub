'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {targets,accounts}=require('../candidate-targets');
const hub={projectAccounts:{list:cli=>cli==='codex'?[{id:'account'}]:[{id:'agyswap:other'}]}};
const options=[{id:'cx',cli:'codex',accountId:'default'},{id:'local',cli:'local',accountId:'server'}];

test('same-model candidates require different goals and valid account choices',()=>{
  const make=(a,b)=>targets(hub,options,{candidates:['cx','cx'],variants:[a,b]});
  assert.throws(()=>make());
  assert.throws(()=>make({direction:'one'},{direction:' one '}));
  assert.throws(()=>make({direction:'one'},{direction:'two',account:'other'}));
  assert.throws(()=>make({direction:'one'},{direction:'x'.repeat(501)}));
  assert.deepEqual(make({direction:'one'},{direction:'two'}).map(x=>x.direction),['one','two']);
  assert.deepEqual(make({account:'account'},{}).map(x=>x.accountId),['account','default']);
  assert.deepEqual(accounts(hub,'agy'),[]);
  assert.equal(targets(hub,options,{candidates:['local','cx']})[0].accountId,'server');
  assert.throws(()=>targets(hub,options,{candidates:['local','cx'],variants:[{account:'account'}]}));
});
