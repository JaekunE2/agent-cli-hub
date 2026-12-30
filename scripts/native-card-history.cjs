'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({cwd,req,id})=>{
  const file=cwd+'/data/projects.json',data=JSON.parse(fs.readFileSync(file));
  const content='이전 대화'.repeat(3500);
  const chat={id:'q1',agent:'codex',account:'fixture-owner',title:'저장 대화',
    messages:[{role:'user',text:'자료 확인',ts:40},{role:'assistant',text:content,ts:45}]};
  const raw=JSON.stringify(chat.messages.map(m=>m.text));
  chat.bodyRef=require('node:crypto').createHash('sha256').update(raw).digest('hex');
  chat.messages=chat.messages.map(({text,...meta})=>meta);
  fs.mkdirSync(file+'.chats',{recursive:true});
  fs.writeFileSync(file+'.chats/'+chat.bodyRef+'.json',raw);
  a(chat.bodyRef);
  data.hidden=['hidden-session'];
  data.links[id]={ids:[],leaderTurns:[{id:'one',prompt:'검토',reply:'확인',taskIds:['first']}],
    subChats:{first:[chat,{id:'other',sessionId:'hidden-session',messages:[{role:'assistant',text:'private'}]}]}};
  data.projects[0].tasks[0].lastOutput='완료 기록';
  fs.writeFileSync(file,JSON.stringify(data));
  const proof={id:'v1',project:id,task:'first',status:'pass',group:'proof',kind:'behavior',
    path:cwd,workspace:cwd,criteria:{behavior:'카드 열기'},createdAt:100};
  fs.writeFileSync(cwd+'/data/verification-runs.json',JSON.stringify([proof,{...proof,status:'fail',createdAt:80}]));
  const api=(op,suffix='',status=200,role='full')=>req('/api/projects/'+op+'?projectId='+id+'&taskId=first'+suffix,null,status,role);
  const v=await api('task-chat');
  a.equal(v.chats.length,1);
  a.equal(v.chats[0].messages[1].text,content);
  a((await api('task-chat','&since='+v.tag)).unchanged);
  a.equal((await api('task-chat-status')).states[0].state,'reply');
  a.equal((await api('leader')).turns[0].prompt,'검토');
  a.equal((await api('behavior-verification')).behavior,'pass');
  a.equal((await api('task-result')).output,'완료 기록');
  a.equal((await api('task-reply')).canSend,false);
  await api('task-chat','',403,'readonly');
  const body=file+'.chats/'+chat.bodyRef+'.json',original=fs.readFileSync(body);
  fs.writeFileSync(body,'[]');
  await api('task-chat','',503);
  fs.writeFileSync(body,original);
  console.log('PASS saved chat, hidden session, file integrity, result, checks and leader');
};
