'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {createRequire} = require('node:module');
const pkg = createRequire(path.resolve(process.argv[2],'payload/hub/server.js'));
require('./check-hub-rules.cjs')(pkg);
const policy = pkg('../runtime/hub-native.node');
for (const name of require('./package-inputs.cjs').nativePolicies)
  assert.throws(()=>pkg.resolve('./'+name.slice(4)),{code:'MODULE_NOT_FOUND'});
const reference = require('../hub/session-policy');
let checks = 0;
function equal(actual,expected) {
  assert.deepEqual(actual,expected);
  checks++;
}
for (const cli of ['claude','codex','cursor','agy']) {
  const dev = require('../hub/adapters/'+cli);
  const app = pkg('./adapters/'+cli);
  for (const model of ['', 'gemini-3.1-pro-high','gemini-3-pro','gemini-4-hydrogen',
    'gemini-4-carbon-high','gemini-pro-orchestrator','GPT-custom-LOW','gpt-oss-120b','gpt-5']) {
    for (const effort of ['', 'low','high','xhigh','max']) {
      for (const skipPermissions of [true,false]) {
        const opts = {resume:'test-id',fork:true,skipPermissions,model,effort};
        equal(app.buildLaunchArgs(opts),dev.buildLaunchArgs(opts));
      }
    }
  }
  for (const text of ['/status','한글\n입력','🎯'.repeat(41),'short']) {
    for (const nativeSlash of [true,false]) {
      equal(app.formatPaste(text,{nativeSlash}),dev.formatPaste(text,{nativeSlash}));
    }
  }
}
for (const args of [[],['--session-id'],['--resume','conversation'],['resume','--last'],
  ['--conversation','한글'],['--session-id','abc','--resume','xyz']]) {
  for (const claude of [true,false]) {
    equal(policy.sessionId(claude,args,'backup'),reference.sessionId(claude,args,'backup'));
  }
}
for (const current of [true,false]) for (const exited of [true,false])
  for (const allow of [true,false]) for (const expected of [undefined,'','a','b']) {
    const args=[current,exited,allow,expected,'a'];
    equal(policy.checkTarget(...args),reference.checkTarget(...args));
  }
equal(policy.sessionOrder([11,12,9,10],[true,false,true,false]),[0,2,1,3]);
const recover = policy.codexRecovery;
const ref = require('../hub/terminal-recovery');
const id = 'aaaaaaaa-bbbb-cccc-dddd-000000000001';
for (const args of [['resume','--last'],['resume',id,'prompt'],['-c','other','prompt'],
  ['/c','codex','--no-daemon','--dangerously-bypass-approvals-and-sandbox','prompt']]) {
  for (const sid of [id,'invalid','']) equal(recover(args,sid),ref(args,sid));
}
const dispatch=policy;
const js=require('../hub/dispatch-policy');
for(const graph of [[],[['a','b']], [['a','b'],['b','a']], [['a','b'],['b','c']]]) {
  for(const end of ['a','b','c'])equal(dispatch.agentCycle('a',end,graph),js.agentCycle('a',end,graph));
}
for(const id of ['s','invalid id','','a:b'])equal(dispatch.wakeTarget('codex',id,'p',''),js.wakeTarget('codex',id,'p',''));
for(const reason of ['APP_FAILED','TARGET_MISSING','TIMEOUT'])for(const nonzero of [true,false])
  equal(dispatch.confirmedFailure('failed',false,true,reason,nonzero),js.confirmedFailure('failed',false,true,reason,nonzero));
const original=require('../hub/project-ownership'), own=pkg('./project-ownership');
const paths=['src','SRC/a','src2','src\\a','한글','한글/a'.normalize('NFD'),'abc/de','abc'];
for(const a of paths)for(const b of paths){
  equal(own.covers(a,b),original.covers(a,b));
  equal(own.overlap(['other',a],[b]),original.overlap(['other',a],[b]));
}
for(const list of [undefined,[],paths])equal(own.overlap(list,['src']),original.overlap(list,['src']));
console.log('Native parity checks:',checks);
