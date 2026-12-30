'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
module.exports=async({get,host,cwd,key})=>{
  const sid=require('node:crypto').randomUUID(),file=p.join(cwd,'작업.html');
  fs.writeFileSync(file,'<h1 id="title">원본</h1>');
  fs.writeFileSync(p.join(cwd,'artifacts-store.json'),JSON.stringify({[sid]:{
    pinned:[{path:file,addedAt:33}],hidden:[]}}));
  const local=async(q={},body,status=200)=>{
    const r=await host.api('artifact-reviews?'+new URLSearchParams({session:sid,path:file,...q}),{
      headers:{'x-token':key,'content-type':'application/json'},method:body?'POST':'GET',
      body:body?JSON.stringify(body):undefined});
    a.equal(r.status,status,'review '+(body?.operation||'read'));
    return q.version?r.text():r.json();
  };
  const create={operation:'create',comment:'제목 색 변경',targetSid:sid,
    message:'화면 확인\n#1\nHTML 요소: #title\n문서 좌표 (왼쪽, 위, 너비, 높이): 0,10,32,70\n코멘트: 제목'};
  const {review:{id}}=await local({},create,201);
  await local({id},{operation:'sent'});
  await local({id},{operation:'sent'});
  await local({id},{operation:'complete'},409);
  await local({id},{operation:'capture'},409);
  a.match(await local({id,version:'before',focus:1}),/#title\{outline/);
  fs.writeFileSync(file,'<h1>변경</h1>');
  a.equal((await local({id},{operation:'capture'})).review.state,'ready');
  a.equal((await local({id},{operation:'complete'})).review.state,'done');
  a.equal(await local({id,version:'after'}),'<h1>변경</h1>');
  a.equal((await local({id})).items[0].region.selector,'#title');
  const reply=await local({},{...create,parentId:id},201);
  const discard={id:reply.review.id};
  await local(discard,{operation:'discard'});
  await local({...discard,version:'before'},null,404);
  await local({},{...create,targetTerm:'0',expectedStartedAt:3},409);
  await local({session:'else',id},null,404);
  await require('./native-artifact-relay.cjs')({sid,file,get,id});
  console.log('PASS snapshot state, no-change conflict, focus, reply, discard, generation, relay isolation');
};
