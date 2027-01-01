'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=dir=>{
  const data=require('./memory-fixture.cjs')(dir);
  const plugin='plugins/call-digest/ui.js';
  if(!(process.env.HUB_STAGED_CHECK&&process.env.HUB_NATIVE_DEV==='0')){
    fs.mkdirSync(path.dirname(path.join(dir,plugin)),{recursive:true});
    fs.copyFileSync(path.join('hub',plugin),path.join(dir,plugin));
  }
  const date='2026-12-25',name='synthetic-caller.wav.txt',query='승인절차 변경';
  const source=path.join(dir,'records'),transcriptsDir=path.join(dir,'text');
  const day=path.join(transcriptsDir,date);
  fs.mkdirSync(day,{recursive:true});
  fs.mkdirSync(source);
  const cfg={callDigest:{source:{type:'local',dir:source},transcriptsDir,summary:{via:'none'}}};
  fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify(cfg));
  const file=path.join(day,name);
  const body=['[00:01:57] 시작합니다.','[00:02:12] 같은 시각의 다른 발언입니다.',
    '[00:02:12] 승인절차 변경 사항을 확인했습니다.',
    '[00:02:16] password=syntheticPrivateValue',
    '[00:02:17] synthetic@example.invalid','[00:02:18] 010-0000-0000'].join('\r\n');
  fs.writeFileSync(file,body);
  const stamp=new Date('2026-12-25T00:00:00Z');
  fs.utimesSync(file,stamp,stamp);
  fs.writeFileSync(path.join(day,'unlinked.txt'),'[00:03:20] 승인절차 변경 미연결발언');
  return {...data,day,date,name,query,body,transcript:file};
};
