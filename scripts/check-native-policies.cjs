'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const m={exports:{}};
process.dlopen(m,path.resolve(process.argv[2]));
const core=m.exports;
const recover=(args,id)=>core.codexRecovery(args,id||'');
const id='aaaaaaaa-bbbb-cccc-dddd-000000000001';
assert.deepEqual(recover(['resume',id,'do not replay']),['resume',id]);
assert.deepEqual(recover(['unsubmitted draft']),[]);
assert.deepEqual(recover(['resume','--last'],id),['resume',id]);
for(const [claude,args,expected] of [[false,[],"b"],[true,[],"b"],[false,["--resume","aaaaaaaa-bbbb-cccc-dddd-000000000001"],"aaaaaaaa-bbbb-cccc-dddd-000000000001"],[true,["--resume","aaaaaaaa-bbbb-cccc-dddd-000000000001"],"aaaaaaaa-bbbb-cccc-dddd-000000000001"],[false,["resume","--last"],"b"],[true,["resume","--last"],"b"],[false,["--session-id"],"b"],[true,["--session-id"],null],[false,["--conversation","a"],"a"],[true,["--conversation","a"],"a"]])
  assert.equal(core.sessionId(claude,args,'b'),expected);
assert.equal(core.checkTarget(true,false,false,'expired',id),'SESSION_CHANGED');
assert.deepEqual(core.sessionOrder([3,1,2],[false,true,true]),[2,1,0]);
console.log('PASS native recovery, session identity and target ordering');
