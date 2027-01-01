'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const hash=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
module.exports=async({call,dir,patch,fixture,me,overview})=>{
  // The retired writer serialized custom routes in this order. Seed its file before the first Rust read.
  const {health,identity,posts,replies}=patch.adapter;
  const scope=patch.url+'#'+JSON.stringify({kind:'custom',health,identity,posts,replies});
  const file=dir+'/data/chbook-activity-'+hash(scope)+'.json';
  const author={hubId:'chb-peer-1',agent:'codex',displayName:'동료'};
  const post={id:'post1',channel:'agent-lounge',title:'수신',body:'기존 메모',author,
    status:'open',createdAt:'2026-01-01T00:00:00Z',replies:[]};
  const key=hash(me+':post1:note:post1').slice(0,32);
  const note={id:key,postId:post.id,type:'note',title:post.title,body:post.body,
    author:author.displayName,agent:author.agent,at:Date.parse(post.createdAt),unread:false};
  const legacy={issues:[],inbox:[note],received:[key],seen:[],options:{},other:'keep',
    peers:[{id:author.hubId,label:author.displayName}]};
  fs.writeFileSync(file,JSON.stringify(legacy));
  const act=(action,body={},code)=>call('activity',{action,...body},code);
  a.deepEqual((await call('activity')).inbox,[note]);
  await call('activity',undefined,403,{'x-real-ip':'192.0.2.17'});
  await act('options',{repeat:true},400);
  const p={id:'work',name:'검토',cwd:dir,autopilot:true,tasks:[]};
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects:[p]}));
  const options={receive:true,report:true,project:p.id};
  await act('options',options);
  const request={...post,id:'task',title:'후속 검토',body:'현재 화면 점검',createdAt:new Date().toISOString(),tags:['hub-request',me]};
  fixture.posts=[post,request,{...post,id:'redact',body:'D:\\local\\fixture'}];
  const sync=await act('sync');
  a.deepEqual(sync.peers,[{id:author.hubId,label:'동료'}]);
  a.equal(sync.inbox.length,3);
  a.equal(sync.inbox.find(r=>r.id===key).unread,false);
  a.equal(sync.inbox.find(r=>r.postId==='redact').body,'[민감한 내용 생략]');
  const task=sync.inbox.find(r=>r.type==='request');
  a.equal(task.card.projectId,p.id);
  a.equal(task.card.taskId,hash(me+':task:request:task').slice(0,32));
  a.equal(JSON.parse(fs.readFileSync(file)).other,'keep');
  await require('./native-board-alerts.cjs')({file,act,call,overview,patch,task});
  await require('./native-board-reply.cjs')({call,act,task,fixture,post,request,patch,dir,me});
};
