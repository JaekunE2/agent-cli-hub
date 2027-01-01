'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const {createHash}=require('node:crypto');
module.exports=async({call,h,dir,key,fixture})=>{
  const file=dir+'/data/projects.json';
  const data=JSON.parse(fs.readFileSync(file)),p=data.projects[0],task=p.tasks[0];
  const target=p.id+'/'+task.id;
  const incidentKey=createHash('sha256').update('project/'+target).digest('hex').slice(0,12);
  const read=async()=> (await call('activity',{action:'sync'})).issues.find(r=>r.key===incidentKey);
  await call('activity',{action:'options',share:false});
  task.reviewStatus='merge-blocked';
  task.lastRun={startedAt:123,agent:'codex'};
  const write=()=>fs.writeFileSync(file,JSON.stringify(data));
  write();
  const before=fixture.sent.length;
  const first=await read();
  a.ok(first?.id,'expected a project incident in the active board');
  a.equal(first.target,target);
  a.equal(first.count,1);
  a.equal(first.unread,true);
  a.equal(first.automatic,undefined);
  a.deepEqual(first.draft,{
    channel:'env-issues',agent:'codex',tags:['hub-issue','project'],
    title:'프로젝트 작업 오류 · merge-blocked ['+incidentKey+']',
    body:'프로젝트 작업 중 merge-blocked (1회).\n같은 증상이 있으면 재현 여부와 해결 방법을 답글로 알려 주세요.\n참조 '+first.id
  });
  await call('activity',{action:'read',id:first.id});
  a.equal((await read()).count,1);
  task.lastRun.startedAt=2345;
  write();
  const second=await read();
  a.equal(second.id,first.id);
  a.equal(second.count,2);
  a.equal(second.unread,false);
  task.reviewStatus='';task.stage='done';write();
  a((await read()).recoveredAt);
  a.equal(fixture.sent.length,before);
  await require('./native-store-action.cjs')({h,dir,key},['command']);
  // App completion and the local incident queue are written independently.
  let failed;
  for(let i=0;i<60&&!failed;i++){
    failed=(await call('activity')).issues.find(r=>r.target==='action-test/fail');
    if(!failed)await new Promise(resolve=>setTimeout(resolve,40));
  }
  a(failed&&failed.reason==='exit 7'&&failed.kind==='app');
  a(!JSON.stringify(failed).includes('redact-me-sample'));
  a.equal(fixture.sent.length,before);
  console.log('PASS CHBook project retries, app failures, recovery and local-only sharing');
};
