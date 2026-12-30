'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
module.exports=async(api,{root,path,dir,write})=>{
  const before=await api('file',{path});
  a.equal(before.abs,root+'/'+path);
  a.equal(before.content,'새 파일\n세 줄\n끝');
  const body={path,expectedHash:before.hash,content:'수정\r\nok'};
  await api('file',body,403,'readonly');
  const saved=await api('file',body);
  a.equal((await api('file',{path:before.abs})).content,body.content);
  a.equal((await api('file',body,409)).currentHash,saved.hash);
  await api('file',{...body,force:true},403);
  const {ids}=await api('history',{path});
  a.equal(ids.length,1);
  a.equal((await api('history',{path,version:ids[0]})).content,before.content);
  const restore={action:'restore',path,id:ids[0],expectedHash:saved.hash};
  await api('operation',restore);
  a.equal((await api('file',{path})).hash,before.hash);
  await api('operation',restore,409);
  await api('operation',{action:'folder',path:'빈 폴더'});
  await api('operation',{action:'file',path:'빈 폴더/초안'});
  await api('operation',{action:'rename',path,destination:'other'},409);
  await api('operation',{action:'rename',path:'빈 폴더/초안',destination:'빈 폴더/저장'});
  const trash=await api('operation',{action:'trash',path});
  a(!trash.backup);
  const undo={action:'untrash',path,id:trash.id};
  await api('operation',{...undo,path:'other'},403);
  write(path,'external');
  await api('operation',undo,409);
  a.equal(fs.readFileSync(p.join(dir,path),'utf8'),'external');
  fs.unlinkSync(p.join(dir,path));
  a((await api('file',body,409)).missing);
  await api('operation',undo);
  a.equal((await api('file',{path})).hash,before.hash);
  fs.symlinkSync(p.dirname(dir),p.join(dir,'linked'),'junction');
  try{await api('file',{path:'linked/.token'},403)}
  finally{fs.unlinkSync(p.join(dir,'linked'))}
};
