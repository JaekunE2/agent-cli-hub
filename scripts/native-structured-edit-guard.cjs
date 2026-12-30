'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({api,id,path,file,start,send,confirm,read,write})=>{
  const headers={'x-real-ip':'192.0.2.2'};
  await api(start,403,{},headers);
  const edit={path,old_text:'short',new_text:'changed'};
  const pending=await send('edit_file',edit);
  const old={id,action:'answer',promptId:pending.prompt.id,value:'allow-once'};
  const remote=await api(null,200,{id},headers);
  a.equal(remote.prompt.id,'local-review');
  a.deepEqual(remote.prompt.buttons,[]);
  a.doesNotMatch(remote.prompt.title,/change\.md|short|changed/);
  const cursor={id,after:remote.revision,offset:0,phase:remote.phase,status:remote.status,toolSeq:remote.toolSeq,
    prompt:remote.prompt.id,compact:1};
  a.equal((await api(null,200,cursor,headers)).changed,false);
  await api(old,403,{},headers);
  await api({...old,automatic:true},403);
  await api({...old,projectId:'p'},403);
  await api({...old,value:'arbitrary'},409);
  await confirm(pending,'deny','failed');
  const another=await send('edit_file',edit);
  await api(old,409);
  fs.renameSync(file,file+'.previous');
  write('short');
  await confirm(another,'allow-once','failed');
  a.equal(read(),'short');
  const deletion=await send('delete_path',{path});
  write('kept');
  await confirm(deletion,'allow-once','failed');
  a.equal(read(),'kept');
  const content='malformed';
  fs.linkSync(file,file+'.alias');
  a.equal((await send('delete_path',{path})).status,'failed');
  fs.unlinkSync(file+'.alias');
  write('password=sample-placeholder');
  a.equal((await send('write_file',{path,content})).status,'failed');
  write('kept');
  for(const [tool,args,flags,remote] of [
    ['write_file',{path,content,approved:true}],
    ['write_file',{path,content:'x'.repeat(2200)}],
    ['write_file',{path:'../something',content}],
    ['write_file',{path,content,cwd:'../'}],
    ['edit_file',{path,old_text:'no-match',new_text:'x'}],
    ['delete_path',{path,recursive:true}],
    ['delete_path',{path},{action:'queue'}],
    ['delete_path',{path},{automatic:true}],
    ['delete_path',{path},{projectId:'test'}],
    ['delete_path',{path},{},headers],
    ['run_command',{command:'fixture-never-run'}]
  ]){
    const denied=await send(tool,args,flags,remote);
    a.equal(denied.status,'failed',tool);
    a.equal(read(),'kept');
  }
  const active=await send('delete_path',{path});
  await api({id,action:'stop',revision:active.revision});
  await api({...old,promptId:active.prompt.id},409);
  a.equal(read(),'kept');
};
