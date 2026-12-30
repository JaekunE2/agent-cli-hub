'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),mod={exports:{}};
process.dlopen(mod,path.resolve(process.argv[2]||'dist/native-target/release/hub_core.dll'));
const core=mod.exports;
const source='hub/routes-sessions.js';
const routes=require('./native-bindings.cjs')(source,fs.readFileSync(source,'utf8'));
assert(routes.includes('new core.StreamReceipts()'));
assert(!routes.includes("require('./terminal-stream-receipts')"));
function run(file,code){
  const absolute=path.resolve(file),req=createRequire(absolute),m={exports:{}};
  function load(id){
    if(id==='../runtime/hub-native.node')return core;
    if(id==='../routes-sessions')return run(source,routes);
    if(id==='../terminal-stream-receipts')return ()=>require('./input-receipts-bridge.cjs')(core);
    return req(id);
  }
  require('node:vm').compileFunction(code,['module','require','__dirname','__filename'],{filename:absolute})
    (m,load,path.dirname(absolute),absolute);
  return m.exports;
}
for(const suite of ['cache','scope','receipts']){
  const file='hub/tests/terminal-stream-'+suite+'.test.js';
  run(file,fs.readFileSync(file,'utf8'));
}
const ledger=new core.StreamReceipts(),id='a'.repeat(32);
assert.equal(ledger.begin(id,'😀'),'SEND');
assert.equal(ledger.begin(id,'😄'),'DELIVERY_CONFLICT');
ledger.finish(id,false);
assert.equal(ledger.begin(id,'😀'),'INPUT_FAILED');
assert.equal(ledger.begin(id),'INPUT_FAILED');
assert.equal(ledger.begin('b'.repeat(32),'😀'.repeat(200001)),'INPUT_FAILED');
console.log('PASS Rust receipt identity, failed delivery and UTF-16 size bound');
