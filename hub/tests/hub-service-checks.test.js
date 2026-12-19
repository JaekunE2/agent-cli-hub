'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {setImmediate:next}=require('node:timers/promises');

test('slow board and failed project scan do not block relay or usage checks',async()=>{
  let tick,finish,board=0,relay=0,usage=0,errors=0;
  const waiting=new Promise(r=>{finish=r;});
  require('../hub-service-checks')({
    localUsage:true,instance:{usageRestart:true},checkUsageServer(){usage++;},
    chbookMonitor:{inspectProjects(){throw Error('test');},inspectRelay(){relay++;}},
    chbookActivity:{poll(){board++;return waiting;}}
  },(fn,ms)=>{tick=fn;assert.equal(ms,60000);return {unref(){}};},()=>{errors++;});
  await next();
  await tick();
  assert.deepEqual([board,relay,usage,errors],[1,2,2,2]);
  finish();await next();await tick();
  assert.deepEqual([board,relay,usage,errors],[2,3,3,3]);
});

test('a remote usage server is never supervised locally',async()=>{
  let calls=0;
  require('../hub-service-checks')({
    localUsage:false,instance:{usageRestart:true},checkUsageServer(){calls++;}
  },()=>({unref(){}}));
  await next();
  assert.equal(calls,0);
});
