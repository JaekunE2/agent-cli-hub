'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const bind=require('./native-bindings.cjs');
const {nativePolicies}=require('./package-inputs.cjs');
const m={exports:{}};
process.dlopen(m,path.resolve(process.argv[2]));
const core=m.exports;
const consumers=['server','term-manager','account-prefs','project-wake','project-wake-target'];
function source(file){
  const code=bind(file,fs.readFileSync(file,'utf8'));
  assert(code.includes("require('../runtime/hub-native.node')"),file);
  for(const name of nativePolicies)assert(!code.includes("'./"+name.slice(4,-3)+"'"),file);
  return code;
}
const server=source('hub/server.js');
const recover=new Function('require',server.match(/^const codexRecoveryArgs = .*;$/m)[0]+'\nreturn codexRecoveryArgs;')(()=>core);
const id='aaaaaaaa-bbbb-cccc-dddd-000000000001';
assert.deepEqual(recover(['resume',id,'do not replay']),['resume',id]);
assert.deepEqual(recover(['unsubmitted draft']),[]);
assert.deepEqual(recover(['resume','--last'],id),['resume',id]);
new Function(source('hub/term-manager.js'));
const cache=new Map();
function run(file){
  if(cache.has(file))return cache.get(file);
  const full=path.resolve(file),req=createRequire(full),mod={exports:{}};
  const code=file.startsWith('hub/tests/')?fs.readFileSync(file,'utf8'):source(file);
  function load(key){
    if(key==='../runtime/hub-native.node')return core;
    if(key==='../terminal-recovery')return recover;
    const name=key.split('/').at(-1);
    if(consumers.includes(name))return run('hub/'+name+'.js');
    return req(key);
  }
  new Function('require','module','exports','__dirname','__filename',code)(load,mod,mod.exports,path.dirname(full),full);
  cache.set(file,mod.exports);
  return mod.exports;
}
const ref=require('../hub/session-policy');
for(const args of [[],['--resume',id],['resume','--last'],['--session-id'],['--conversation','a']])
  for(const claude of [false,true])assert.equal(core.sessionId(claude,args,'b'),ref.sessionId(claude,args,'b'));
assert.equal(core.checkTarget(true,false,false,'expired',id),'SESSION_CHANGED');
assert.deepEqual(core.sessionOrder([3,1,2],[false,true,true]),[2,1,0]);
run('hub/tests/account-prefs.test.js');
run('hub/tests/project-wake.test.js');
