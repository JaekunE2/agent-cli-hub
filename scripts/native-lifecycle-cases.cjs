'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({dir,work,sid,h,key,post,pty,terms,wait})=>{
  const id='127';
  const code="process.stdin.once('data',v=>process.exit(v.toString().trim()==='/exit'?0:3));console.log('READY');setTimeout(()=>process.exit(4),9000)";
  const spawn=(meta,body=code)=>pty('spawn',{id,cmd:process.execPath,cwd:work,args:['-e',body],
    env:{SystemRoot:process.env.SystemRoot},meta});
  const row=async()=> (await terms()).find(t=>t.id===id);
  const meta={agent:'codex',kind:'codex',sessionId:sid,cwd:work,status:'idle'};
  const {startedAt,pid}=await spawn(meta);
  const target={id,startedAt};
  await wait(async()=> (await pty('buf?id='+id)).buf.includes('READY'));
  await Promise.all([
    require('./native-lifecycle-read.cjs')({id,sid,startedAt,pid,h,key}),
    require('./native-lifecycle-traces.cjs')({dir,work,sid,id,startedAt,h}),
  ]);
  a.equal((await post('hibernate-check',target)).eligible,false);
  a.deepEqual((await post('dedupe',{})).removed,[]);
  a.equal((await h.api('term/windows?id='+id+'&expectedStartedAt=1')).status,409);
  a.equal((await h.api('window/shot?hwnd=1&pid=1')).status,404);
  await post('hibernate',target,409);
  await post('cleanup',{...target,cleanup:'dormant'},409);
  await post('cleanup',{...target,cleanup:'exited'},409);
  await post('close',{...target,startedAt:1},409);
  await post('close',{...target,killPids:[pid]},409);
  await post('close',{...target,deleteSessionId:'wrong'},409);
  await post('close',target,403,{'x-hub-relay-role':'full'});
  await post('wake',target,409);
  a.equal((await post('discard-unused',target)).removed,false);
  a.equal((await row()).exited,null);
  const before=await pty('buf?id='+id);
  a.ok((await pty('hibernate',{...target,pid,sessionId:sid,revision:before.revision})).ok);
  await wait(async()=> (await row()).exited===0);
  await post('cleanup',{...target,cleanup:'exited'},409);
  const awake=await post('wake',target);
  a.equal(awake.id,id);
  a.ok(awake.startedAt>startedAt);
  await post('wake',target,409);
  await wait(async()=> (await row()).exited===0);
  a.equal((await terms()).length,1);
  a.equal((await row()).meta.sessionId,sid);
  a.equal(fs.readFileSync(work+'/resume.log','utf8').trim(),id+' resume '+sid);
  await post('cleanup',{...target,cleanup:'exited'},409);
  await post('cleanup',{id,startedAt:awake.startedAt,cleanup:'exited'});
  a.equal((await terms()).length,0);
  await require('./native-lifecycle-guards.cjs')({dir,id,meta,spawn,post,pty,row,wait,h});
  await require('./native-lifecycle-timeline.cjs')({dir,h,id,meta,wait,row,spawn,post});
  await require('./native-lifecycle-model.cjs')({dir,h,key,id,meta,wait,row,spawn,post});
};
