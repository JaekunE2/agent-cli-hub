'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({create,api,wait})=>{
  const cwd=create.cwd;
  const target=name=>path.join(cwd,name);
  const write=(name,s)=>fs.writeFileSync(target(name),s);
  const read=name=>fs.readFileSync(target(name),'utf8');
  const exists=name=>fs.existsSync(target(name));
  const {id}=await api({...create,allowFileChanges:true},201);
  let revision=0;
  const next=async previous=>{
    const v=await wait(id,v=>v.prompt&&v.prompt.id!==previous||['failed','done'].includes(v.status));
    revision=v.revision;
    return v;
  };
  const send=async(tool,b)=>{
    await api({id,action:'send',revision,text:'tool:|'+tool+'|'+JSON.stringify(b)},202);
    return next();
  };
  const answer=async(v,value='allow-once')=>{
    a.ok(v.prompt?.localOnly,v.error);
    await api({id,action:'answer',promptId:v.prompt.id,value});
    return next(v.prompt.id);
  };
  const undo=({id,path,action,hash},status=200)=>api({cwd,id,path,action,expectedHash:hash},status,{},{},'code/operation');
  const receipts=v=>{
    a.equal(v.status,'done',v.error);
    return v.messages.at(-1).tools.at(-1).recovery;
  };
  write('a.txt','old\n');
  const patch='*** Begin Patch\n*** Update File: a.txt\n@@\n-old\n+new\n*** Add File: b.txt\n+added\n*** End Patch';
  const prepare=async()=>{
    const first=await send('apply_patch',{patch});
    a.match(first.prompt.title,/1 \/ 2.*\n.*\n.*a.txt/);
    const last=await answer(first);
    a.match(last.prompt.title,/2 \/ 2.*\n.*\n.*b.txt/);
    a.equal(read('a.txt'),'old\n');
    a.equal(exists('b.txt'),false);
    return last;
  };
  a.equal((await answer(await prepare(),'deny')).status,'failed');
  const conflict=await prepare();
  write('b.txt','external');
  a.equal((await answer(conflict)).status,'failed');
  a.equal(read('b.txt'),'external');
  fs.renameSync(target('b.txt'),target('outside.txt'));
  const [modified,created]=receipts(await answer(await prepare()));
  a.equal(read('a.txt'),'new\n');
  a.equal(read('b.txt'),'added\n');
  await undo(modified);await undo(created);
  a.equal(read('a.txt'),'old\n');a.equal(exists('b.txt'),false);
  await require('./native-structured-edit-folders.cjs')({send,answer,receipts,undo,write,read,target,exists});
};
