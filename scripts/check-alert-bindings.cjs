'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),mod={exports:{}};
process.dlopen(mod,path.resolve(process.argv[2]||'dist/native-target/release/hub_core.dll'));
const core=mod.exports;
function load(file){
  const original=createRequire(path.resolve(file));
  return name=>{
    if(name==='../runtime/hub-native.node')return core;
    if(name==='../routes-workspace-prefs'){
      const src='hub/routes-workspace-prefs.js',m={exports:{}};
      new Function('module','require',require('./native-bindings.cjs')(src,fs.readFileSync(src,'utf8')))(m,load(src));
      return m.exports;
    }
    if(['../attention-seen','../project-attention','../schedule-attention'].includes(name)){
      const arg=name==='../project-attention'?'':name==='../attention-seen'?'hub':'data';
      const call="require('./"+name.slice(3)+"')"+(arg?'('+arg+')':'');
      const fn=new Function('require',arg||'unused','return '+require('./alert-bindings.cjs')(file,call));
      return arg?value=>fn(load(file),value):fn(load(file));
    }
    return original(name);
  };
}
for(const suite of ['attention-seen','completion-seen','schedule-recovery','project-plan-protection']){
  const file='hub/tests/'+suite+'.test.js';
  new Function('require','__dirname',fs.readFileSync(file,'utf8'))(load(file),path.dirname(path.resolve(file)));
}
const old=require('../hub/attention-seen')({});
for(const row of [{kind:'projects',id:'한글',task:'t',version:2},{kind:'schedules',id:'s',event:'fail',at:14},
  {kind:'recent',id:'z',version:'a',event:'new'},{kind:'term',id:'q'}]){
  assert.equal(core.alertId(JSON.stringify(row))??undefined,old.identify(row).ackId);
}
