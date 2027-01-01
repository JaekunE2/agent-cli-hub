'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const sha=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
module.exports=async({cwd,req,id})=>{
  const file=cwd+'/data/projects.json',data=JSON.parse(fs.readFileSync(file));
  const content='이전 대화'.repeat(3500);
  const chat={id:'q1',agent:'codex',account:'fixture-owner',title:'저장 대화',
    messages:[{role:'user',text:'자료 확인',ts:40},{role:'assistant',text:content,ts:45}]};
  const raw=JSON.stringify(chat.messages.map(m=>m.text));
  chat.bodyRef=sha(raw);
  chat.messages=chat.messages.map(({text,...meta})=>meta);
  fs.mkdirSync(file+'.chats',{recursive:true});
  const body=file+'.chats/'+chat.bodyRef+'.json';
  fs.writeFileSync(body,raw);
  a(chat.bodyRef);
  data.hidden=['hidden-session'];
  data.links[id]={ids:[],leaderTurns:[{id:'one',prompt:'검토',reply:'확인',taskIds:['first']}],
    subChats:{first:[chat,{id:'other',sessionId:'hidden-session',messages:[{role:'assistant',text:'private'}]}]}};
  data.projects[0].tasks[0].lastOutput='완료 기록';
  fs.writeFileSync(file,JSON.stringify(data));
  const proof={id:'v1',project:id,task:'first',status:'pass',group:'proof',kind:'behavior',
    path:cwd,workspace:cwd,criteria:{behavior:'카드 열기'},createdAt:100};
  const save=()=>fs.writeFileSync(cwd+'/data/verification-runs.json',
    JSON.stringify([proof,{...proof,id:'v0',status:'fail',createdAt:80}]));
  save();
  const api=(op,suffix='',status=200,role='full')=>req('/api/projects/'+op+'?projectId='+id+'&taskId=first'+suffix,null,status,role);
  const v=await api('task-chat');
  a.equal(v.chats.length,1);
  a.equal(v.chats[0].messages[1].text,content);
  a((await api('task-chat','&since='+v.tag)).unchanged);
  a.equal((await api('task-chat-status')).states[0].state,'reply');
  a.equal((await api('leader')).turns[0].prompt,'검토');
  const status=async expected=>a.equal((await api('behavior-verification')).behavior,expected);
  await status('unknown');
  const st=fs.statSync(cwd,{bigint:true});
  const binding={path:cwd,source:cwd,key:process.platform==='win32'?cwd.toLowerCase():cwd,identity:st.dev+':'+st.ino};
  fs.writeFileSync(cwd+'/data/workspace-contexts.json',JSON.stringify({schemaVersion:1,
    trustedFolders:[{id:'trusted',binding}],sessionFolders:{},trustRevision:1}),{flag:'wx'});
  const src='require("node:test")("card",()=>{})';
  proof.path='card.test.cjs';
  const test=cwd+'/'+proof.path;
  fs.writeFileSync(test,src,{flag:'wx'});
  proof.version=sha(src);
  save();
  await status('pass');
  fs.writeFileSync(test,src.replace('card','edit'));
  await status('unknown');
  fs.writeFileSync(test,src);
  await status('pass');
  a.equal((await api('task-result')).output,'완료 기록');
  a.equal((await api('task-reply')).canSend,false);
  await api('task-chat','',403,'readonly');
  fs.writeFileSync(body,'[]');
  await api('task-chat','',503);
  fs.writeFileSync(body,raw);
  console.log('PASS card history, privacy and evidence');
};
