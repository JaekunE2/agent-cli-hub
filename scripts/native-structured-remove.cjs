'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({api,create,wait,state,dir})=>{
  const {id}=await api(create,201);
  const file=path.join(dir,'data','structured-chat',id+'.json');
  const original=JSON.parse(fs.readFileSync(file));
  const save=v=>fs.writeFileSync(file,JSON.stringify({...original,...v}));
  const remove=(status=200,headers={})=>api({id},status,{},headers,'recent/hide');
  const backup=(action,b={},code=200)=>api({action,...b},code,{},{},'session/backup');
  await remove(403,{'x-real-ip':'192.0.2.3'});
  save({agent:'codex'});
  await remove(404);
  for(const extra of [{projectReceipt:'fixed'},{queue:[{id:'q'}]},{status:'working'}]){
    save(extra);await remove(409);
    a.deepEqual(JSON.parse(fs.readFileSync(file)),{...original,...extra});
  }
  save({});
  await api({id,action:'send',text:'hold',revision:0},202);
  await wait(id,c=>c.partial==='처음🚀');
  try{await remove(409)}finally{state.release()}
  await wait(id,c=>c.status==='done');
  save({status:'done',messages:[
    {role:'user',text:'first'},
    {role:'user',text:'masked',secret:true},
    {role:'assistant',text:'answer'}
  ]});
  const content=fs.readFileSync(file);
  await backup('save',{onDelete:true,folder:dir});
  const target=path.join(dir,'Hub Session Backups');
  const name='local-'+id+'-'+require('node:crypto').createHash('sha256').update(content).digest('hex')+'.json.gz';
  const dest=path.join(target,name);
  fs.writeFileSync(dest,'damaged');
  await remove(409);
  a.deepEqual(fs.readFileSync(file),content);
  fs.renameSync(dest,dest+'.bad');
  a.equal((await remove()).deletedLocal,true);
  a.equal(fs.existsSync(file),false);
  a.deepEqual(require('node:zlib').gunzipSync(fs.readFileSync(dest)),content);
  a.ok((await backup('list')).some(v=>v.agent==='local'&&v.id===id&&v.name===name));
  const preview=await backup('preview',{name});
  a.equal(preview.id,id);
  a.deepEqual(preview.rows.map(v=>v.text),['first','[비공개 입력]','answer']);
  a.equal((await backup('preview',{name,before:1})).rows.length,1);
  await api(null,404,{id});
  await remove(404);
  a.equal(fs.existsSync(file),false);
  await backup('save',{onDelete:false,folder:''});
};
