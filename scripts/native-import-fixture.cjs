'use strict';
const path=require('node:path'),{spawnSync}=require('node:child_process');
const arg=process.argv[2];
const payload=arg&&arg!=='--native'?path.resolve(arg,'payload'):null;
const hub=payload?path.join(payload,'hub'):path.resolve(__dirname,'../hub');
const entry=path.resolve(__dirname,'../hub/import-existing.js');

function native(exe,src,dest,env){
  const child=spawnSync(exe,[src],{cwd:dest,env,windowsHide:true,timeout:15000,stdio:'ignore'});
  if(child.error)throw child.error;
  if(child.status===0)return;
  const code=({1:'INVALID',2:'USED',3:'EMPTY'})[child.status];
  if(!code)throw Error('Unexpected hub-import exit: '+(child.signal||child.status));
  throw Object.assign(Error('hub-import: '+code),{code});
}

function transfer(src,dest,env){
  if(!arg)return require(entry)(src,dest);
  const exe=payload?path.join(payload,'runtime/hub-import.exe'):
    path.resolve(__dirname,'../dist/native-target/debug/hub-import.exe');
  return native(exe,src,dest,env);
}
module.exports={entry,hub,transfer,native};
