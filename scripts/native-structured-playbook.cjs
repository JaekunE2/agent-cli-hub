'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({api,dir,key,create,wait})=>{
  const root=path.join(dir,'vault-books');
  fs.mkdirSync(root);
  await api({vaultDir:root},200,{},{},'vault/dir');
  const draft=(b,status=200)=>api(b,status,{},{},'playbook/draft');
  const save=(b,status=200,headers={})=>api(b,status,{},headers,'playbook/save');
  const book=await draft({name:'Pinned-1',messages:[
    {role:'user',text:'Inspect src/app.rs and src\\app.rs'},
    {role:'user',text:'do-not-copy',secret:true},
    {role:'tool',text:'tool-output'},
    {role:'assistant',text:'Completed /home/private/example. '+key}
  ]});
  a.equal(book.slug,'pinned-1');
  a.equal(book.stepCount,1);
  a.equal(book.fileCount,1);
  a.ok(!JSON.stringify(book).includes(key));
  a.doesNotMatch(book.content,/do-not-copy|private|tool-output/);
  const data={slug:book.slug,content:book.content};
  await save(data,403,{'x-real-ip':'192.0.2.2'});
  await save({...data,slug:'../bad'},400);
  await save({...data,slug:'con'},400);
  await save({...data,content:'a'.repeat(262145)},400);
  await save({...data,content:key},400);
  const saved=await save(data);
  a.equal(saved.path,path.join(root,'skills',data.slug,'SKILL.md'));
  a.equal(fs.readFileSync(saved.path,'utf8'),data.content);
  await save(data);
  await save({...data,content:'accidental replacement'},409);
  a.equal(fs.readFileSync(saved.path,'utf8'),data.content);
  const {id}=await api(create,201);
  await api({action:'send',id,revision:0,text:'Inspect src/flow.rs'},202);
  await wait(id,d=>d.status==='done');
  const fromSession=await draft({session:'recent:'+id,name:'session-demo'});
  a.equal(fromSession.stepCount,1);
  a.match(fromSession.content,/src\/flow.rs/);
  a.equal(fromSession.fileCount,1);
  await draft({session:'term:unknown'},400);
  await draft({session:'recent:missing'},404);
  const reply=await api(null,200,{name:data.slug},{},'vault/skill');
  a.equal(reply.content,book.content);
  const original=path.join(dir,'vault');
  fs.mkdirSync(original,{recursive:true});
  await api({vaultDir:original},200,{},{},'vault/dir');
};
