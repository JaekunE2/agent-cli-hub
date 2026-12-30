'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const id=()=>require('node:crypto').randomUUID().replaceAll('-','');
module.exports=async({dir,create,key,api,host})=>{
  const proj={id:'demo',name:'sample',goal:'verify',agent:'codex',cwd:create.cwd,
    tasks:[{id:'t',title:'read only',detail:'answer on task only'}]};
  const file=path.join(dir,'data','projects.json');
  const lost=id();
  const prior={id:'existing',sessionId:'',title:'history',agent:'codex',messages:[{
    role:'user',text:'question',ts:'2026-01-01',turn:{id:lost,state:'running'}}]};
  fs.writeFileSync(file,JSON.stringify({projects:[proj],hidden:['hidden-fixture'],links:{demo:{
    subChatReceipts:{t:{[lost]:{chatId:prior.id,state:'running'}}},subChats:{t:[prior,{id:"private",sessionId:"hidden-fixture",messages:[{role:"assistant",text:"reserved"}]}]}}}}));
  const q={projectId:proj.id,taskId:'t'},url='projects/task-chat';
  const get=extra=>api(null,200,{...q,...extra},{},url);
  const send=(b,status=200,h={})=>api({...q,...b},status,{},h,url);
  const edit=async(method,b,status=200)=>{
    const r=await host.api(url,{method,headers:{'content-type':'application/json','x-token':key},
      body:JSON.stringify({...q,...b})});
    const v=await r.json();a.equal(r.status,status,v.error);return v;
  };
  const first=await get({requestId:lost});
  a.equal(first.receipt.state,'unconfirmed');
  a.equal(first.chats.length,1);
  await edit('PATCH',{chatId:'private',title:'overwrite'},404);
  await send({chatId:'private',prompt:'one'},404);
  a.ok(first.requestReceipts&&first.confirmTurns&&first.messageActions);
  a.equal((await get({requestId:lost,since:first.tag})).unchanged,true);
  await send({prompt:'secret '+key},403,{'x-real-ip':'192.0.2.8'});
  await send({prompt:'one'},409);
  await edit('DELETE',{chatId:prior.id},409);
  await send({chatId:prior.id,confirmTurn:lost});
  a.equal((await get({requestId:lost})).receipt.state,'checked');
  await send({prompt:'one',requestId:'invalid'},400);
  await send({prompt:'secret '+key},400);
  await send({prompt:'one',agent:'codex',account:'missing'},400);
  await require('./native-structured-task-turn.cjs')({send,get,edit,id,file,key});
};
