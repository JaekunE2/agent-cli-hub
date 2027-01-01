'use strict';
const path=require('node:path'),a=require('node:assert/strict');
const mod={exports:{}};
process.dlopen(mod,path.resolve(process.argv[2]||'dist/native-target/release/hub_core.dll'));
const core=mod.exports;
const id=i=>i.toString(16).padStart(32,'0');

async function ledger(){
  const rows=new core.StreamReceipts();
  a.equal(rows.begin(id(0),'😀'),'SEND');
  a.equal(rows.begin(id(0),'😄'),'DELIVERY_CONFLICT');
  rows.finish(id(0),false);
  a.equal(rows.begin(id(0),'😀'),'INPUT_FAILED');
  a.equal(rows.begin(id(0)),'INPUT_FAILED');
  a.equal(rows.begin(id(1),'😀'.repeat(200001)),'INPUT_FAILED');
  a.equal(rows.begin(id(1),'😀'.repeat(200000)),'SEND');

  // The same Rust Recent ledger is exposed here with an explicit pending phase.
  const send=require('./input-receipts-bridge.cjs')(core),term={};
  const gate=Promise.withResolvers();
  const writes=Array.from({length:128},(_,i)=>send(term,()=>gate.promise,id(i),1,'x'));
  let calls=0;
  const next=()=>send(term,()=>{calls++;return true},id(128),1,'y');
  a.equal((await next())[0],409);
  const pending=await send(term,null,id(0),1);
  a.equal(pending[0],202);
  a.equal(pending[1].code,'DELIVERY_PENDING');
  a.equal((await send(term,()=>++calls,id(0),1,'x'))[0],202);
  a.equal((await send(term,()=>++calls,id(0),1,'z'))[1].code,'DELIVERY_CONFLICT');
  a.equal(calls,0);
  gate.resolve(true);
  for(const [status] of await Promise.all(writes))a.equal(status,200);
  a.equal((await next())[0],200);
  a.equal((await send(term,null,id(0),1))[1].code,'DELIVERY_MISSING');
  a.equal((await send(term,null,id(1),1))[0],200);
  for(const [scope,start] of [[{},1],[term,2]])
    a.equal((await send(scope,null,id(1),start))[1].code,'DELIVERY_MISSING');
  const fail=()=>{calls++;return false};
  for(const fn of [fail,null,fail])a.equal((await send(term,fn,id(129),1,'y'))[1].code,'INPUT_FAILED');
  a.equal(calls,2);
  console.log('PASS Rust pending cap, expiry order, identity, failed delivery, UTF-16 limit');
}
ledger().then(()=>require('./native-schedule-terminal.cjs')(require('./native-input-receipts-pty.cjs')))
  .catch(e=>{console.error(e);process.exitCode=1});
