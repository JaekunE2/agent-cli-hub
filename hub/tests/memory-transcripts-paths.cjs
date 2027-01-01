'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({data,add,link})=>{
  const {day,name,body}=data;
  for(const date of ['2026-02-29','2026-12-00','2026-13-20','2026-12-25/..','2026/12/25','',null]){
    await add({date},400);
  }
  for(const name of ['../x.txt','..\\x.txt','/outside.txt','C:\\x.txt','\\\\synthetic\\x.txt',
    'x.wav:stream.txt','\0.txt','x.mp3','x.txt.','x.txt ','','.',null])await add({name},400);
  const bad='2026-02-29';
  fs.mkdirSync(path.join(day,'..',bad));
  fs.writeFileSync(path.join(day,'..',bad,name),body);
  await add({date:bad},400);
  for(const [name,value] of [['audio.wav',body],['malformed.txt',Buffer.from([255,254,252])],
    ['huge.txt',Buffer.alloc(4*1024*1024+1,65)]]){
    fs.writeFileSync(path.join(day,name),value);
    await add({name},400);
  }
  const source=path.join(day,'unlinked.txt');
  fs.linkSync(source,path.join(day,'hard.txt'));
  await add({name:'hard.txt'},400);
  const date='2026-12-26';
  fs.symlinkSync(day,path.join(day,'..',date),'junction');
  await add({date},400);
  const target=path.join(day,'symbolic.txt');
  try{fs.symlinkSync(path.join(day,name),target,'file')}
  catch(e){
    if(e.code!=='EPERM')throw e;
    console.log('SKIP file symlink creation (EPERM)');
  }
  if(fs.existsSync(target))await add({name:'symbolic.txt'},400);
  a.equal((await link('list')).links.length,1);
  console.log('PASS date, leaf, malformed, size, hard link and directory junction');
};
