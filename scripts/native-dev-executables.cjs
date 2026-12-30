'use strict';
// A running Windows process pins the image. Keep Cargo's output replaceable during parallel checks.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=source=>{
  if(process.platform!=='win32'||process.env.HUB_NATIVE_DEV!=='1'||source!==path.resolve('dist/native-target/debug'))return source;
  const target=fs.mkdtempSync(path.resolve('dist/native-target/check-'));
  const names=['hub-server.exe','ptyhost.exe'];
  function stamps(){
    return names.map(n=>{
      const s=fs.lstatSync(path.join(source,n),{bigint:true});
      a(s.isFile()&&s.size>0n,n);
      return [s.dev,s.ino,s.size,s.mtimeNs];
    });
  }
  process.once('exit',()=>{
    try{
      if(fs.realpathSync.native(target)!==target)return;
      for(const n of names)fs.rmSync(path.join(target,n),{force:true});
      fs.rmdirSync(target);
    }catch(e){console.warn('Kept developer test runtime',path.basename(target),e.code)}
  });
  const before=stamps();
  for(const n of names)fs.copyFileSync(path.join(source,n),path.join(target,n),fs.constants.COPYFILE_EXCL);
  a.deepEqual(stamps(),before,'Build changed during the test snapshot. Reuse the completed build.');
  return target;
};
