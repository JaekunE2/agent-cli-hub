'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,api,create,state,wait})=>{
  const {id}=await api(create,201);
  const paths=['projects.json','session-archive.json'].map(name=>path.join(dir,'data',name));
  const snapshot=paths.map(p=>fs.existsSync(p)?fs.readFileSync(p):null);
  const set=(i,v)=>fs.writeFileSync(paths[i],JSON.stringify(v));
  const deny=async()=>{
    await api(null,404,{id});
    await api(null,404,{id,after:1,offset:1,compact:1});
    await api({id,action:'queue',text:'must stay hidden'},404);
    a.ok(!(await api(null,200,{agent:'local'})).chats.some(chat=>chat.id===id));
  };
  await api({action:'send',text:'hold',id,revision:0},202);
  await wait(id,c=>c.partial==='처음🚀');
  try{
    set(0,{hidden:[id]});await deny();
    set(0,{hidden:[]});
    set(1,[id]);await deny();
    set(1,[]);
  }finally{
    paths.forEach((p,i)=>snapshot[i]?fs.writeFileSync(p,snapshot[i]):fs.writeFileSync(p,i?'[]':'{}'));
    state.release();
  }
  const chat=await wait(id,c=>c.status==='done');
  a.equal(chat.messages.length,2);
  a.equal(chat.messages[1].text,'처음🚀완료');
};
