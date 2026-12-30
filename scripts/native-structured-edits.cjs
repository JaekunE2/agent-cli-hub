'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async shared=>{
  const {api,wait,create,state}=shared;
  const path='change.md',file=create.cwd+'/'+path;
  const read=()=>fs.readFileSync(file,'utf8');
  const write=text=>fs.writeFileSync(file,text);
  const start={...create,allowFileChanges:true};
  const {id,canReviewEdits,allowFileChanges}=await api(start,201);
  a.ok(canReviewEdits&&allowFileChanges);
  let revision=0;
  const send=async(tool,args,extra={},headers={})=>{
    const text='tool:|'+tool+'|'+JSON.stringify(args);
    await api({id,action:'send',revision,text,...extra},202,{},headers);
    const out=await wait(id,v=>v.prompt||v.status==='failed');
    revision=out.revision;
    return out;
  };
  const confirm=async(v,value='allow-once',status='done')=>{
    a.ok(v.prompt?.localOnly,v.error);
    a.match(v.prompt.title,/change\.md/);
    a.deepEqual(v.prompt.buttons.map(o=>o.value),['deny','allow-once']);
    await api({id,action:'answer',promptId:v.prompt.id,value});
    const end=await wait(id,v=>['done','failed'].includes(v.status));
    a.equal(end.status,status,end.error);
    revision=end.revision;
    return end.messages.at(-1).tools.at(-1).recovery;
  };
  const undo=({id,hash,action},status=200)=>api({id,action,cwd:create.cwd,path,expectedHash:hash},
    status,{},{},'code/operation');
  write('line\nlast\n');
  const edit={file_path:path,old_string:'line',new_string:'first'};
  const first=await send('edit_file',edit);
  a.ok(state.calls.at(-1).tools.some(t=>t.function.name==='edit_file'));
  a.equal(read(),'line\nlast\n');
  const saved=await confirm(first);
  a.equal(read(),'first\nlast\n');
  write('changed');
  await undo(saved,409);
  a.equal(read(),'changed');
  write('first\nlast\n');
  await undo(saved);
  a.equal(read(),'line\nlast\n');
  const patch='*** Begin Patch\n*** Update File: change.md\n@@\n-line\n+updated\n*** End Patch';
  await confirm(await send('apply_patch',{patch}));
  a.equal(read(),'updated\nlast\n');
  const diff=['```diff','diff --git a/change.md b/change.md','index 7d123..fb122 100644',
    '--- a/change.md','+++ b/change.md','@@ -1 +1 @@','-updated','+revised','```'].join('\n');
  await confirm(await send('apply_patch',{diff}));
  a.equal(read(),'revised\nlast\n');
  await confirm(await send('write_file',{path,content:'short'}));
  a.equal(read(),'short');
  const trash=await confirm(await send('delete_path',{path}));
  a.equal(fs.existsSync(file),false);
  await undo(trash);
  a.equal(read(),'short');
  await require('./native-structured-edit-guard.cjs')({...shared,id,path,file,start,send,confirm,read,write});
};
